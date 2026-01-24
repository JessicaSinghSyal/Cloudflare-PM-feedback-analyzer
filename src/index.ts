export interface Env {
	AI: Ai;
	DB: D1Database;
}

function calculatePriority(item: any): { score: number; level: string } {
	let score = 50;
	
	const content = item.content.toLowerCase();
	
	if (content.includes('urgent') || content.includes('critical') || content.includes('asap')) score += 30;
	if (content.includes('broken') || content.includes('not working') || content.includes('error')) score += 20;
	if (content.includes('!!')) score += 15;
	
	if (item.sentiment === 'negative') score += 25;
	if (item.sentiment === 'positive') score -= 20;
	
	if (item.source?.toLowerCase().includes('support')) score += 15;
	if (item.category === 'Bug') score += 20;
	if (item.category === 'Feature Request') score += 10;
	
	const daysOld = Math.floor((Date.now() - new Date(item.created_at).getTime()) / (1000 * 60 * 60 * 24));
	if (daysOld <= 1) score += 15;
	else if (daysOld <= 3) score += 10;
	else if (daysOld <= 7) score += 5;
	
	score = Math.min(100, Math.max(0, score));
	
	let level = 'Low';
	if (score >= 75) level = 'High';
	else if (score >= 50) level = 'Medium';
	
	return { score, level };
}

async function analyzeSentiment(text: string, ai: Ai) {
	try {
		const response = await ai.run('@cf/huggingface/distilbert-sst-2-int8', {
			text: text
		});
		
		const topSentiment = response[0].reduce((prev: any, current: any) => 
			(prev.score > current.score) ? prev : current
		);
		
		return {
			sentiment: topSentiment.label.toLowerCase(),
			score: topSentiment.score
		};
	} catch (error) {
		console.error('AI analysis failed:', error);
		return { sentiment: 'neutral', score: 0.5 };
	}
}

async function generateActionItems(feedback: any[], ai: Ai) {
	try {
		const urgentItems = feedback.filter((item: any) => {
			const priority = calculatePriority(item);
			return priority.level === 'High';
		});
		
		const categories = feedback.reduce((acc: any, item: any) => {
			if (item.category) {
				acc[item.category] = (acc[item.category] || 0) + 1;
			}
			return acc;
		}, {});
		
		const topCategory = Object.entries(categories).sort(([,a]: any, [,b]: any) => b - a)[0];
		
		const actions = [];
		
		if (urgentItems.length > 0) {
			actions.push({
				priority: 'High',
				action: `Address ${urgentItems.length} urgent item(s) immediately`,
				detail: urgentItems[0].content.substring(0, 80) + '...',
				category: 'Immediate Action'
			});
		}
		
		if (topCategory && topCategory[1] >= 3) {
			actions.push({
				priority: 'Medium',
				action: `${topCategory[0]} is trending - consider dedicated sprint`,
				detail: `${topCategory[1]} feedback items mention this topic`,
				category: 'Strategic Planning'
			});
		}
		
		const bugs = feedback.filter((item: any) => item.category === 'Bug').length;
		if (bugs >= 2) {
			actions.push({
				priority: 'Medium',
				action: `${bugs} bugs reported - schedule engineering triage meeting`,
				detail: 'Multiple bug reports need investigation',
				category: 'Engineering Coordination'
			});
		}
		
		const featureRequests = feedback.filter((item: any) => item.category === 'Feature Request');
		if (featureRequests.length >= 2) {
			actions.push({
				priority: 'Low',
				action: `Review ${featureRequests.length} feature requests for Q2 roadmap`,
				detail: 'Consider customer demand for new features',
				category: 'Product Planning'
			});
		}
		
		return actions.slice(0, 4);
	} catch (error) {
		console.error('Action generation failed:', error);
		return [];
	}
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		
		const corsHeaders = {
			'Access-Control-Allow-Origin': '*',
			'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
			'Access-Control-Allow-Headers': 'Content-Type',
		};

		if (request.method === 'OPTIONS') {
			return new Response(null, { headers: corsHeaders });
		}

		if (url.pathname === '/' && request.method === 'GET') {
			return new Response(getHTML(), {
				headers: {
					'Content-Type': 'text/html',
					...corsHeaders
				}
			});
		}

		if (url.pathname === '/api/feedback' && request.method === 'GET') {
			try {
				const { results } = await env.DB.prepare(
					'SELECT * FROM feedback ORDER BY created_at DESC'
				).all();

				const analyzedFeedback = await Promise.all(
					results.map(async (item: any) => {
						if (!item.sentiment) {
							const analysis = await analyzeSentiment(item.content, env.AI);
							item.sentiment = analysis.sentiment;
							item.sentiment_score = analysis.score;
						}
						
						const priority = calculatePriority(item);
						item.priority_score = priority.score;
						item.priority_level = priority.level;
						
						return item;
					})
				);

				return new Response(JSON.stringify(analyzedFeedback), {
					headers: {
						'Content-Type': 'application/json',
						...corsHeaders
					}
				});
			} catch (error: any) {
				return new Response(JSON.stringify({ error: error.message }), {
					status: 500,
					headers: {
						'Content-Type': 'application/json',
						...corsHeaders
					}
				});
			}
		}

		if (url.pathname === '/api/insights' && request.method === 'GET') {
			try {
				const { results } = await env.DB.prepare(
					'SELECT * FROM feedback'
				).all();

				const sentimentCounts: any = { positive: 0, negative: 0, neutral: 0 };
				const categoryCounts: any = {};
				const sourceCounts: any = {};
				const priorityCounts: any = { High: 0, Medium: 0, Low: 0 };

				for (const item of results) {
					let sentiment = item.sentiment;
					if (!sentiment) {
						const analysis = await analyzeSentiment(item.content, env.AI);
						sentiment = analysis.sentiment;
					}
					
					sentimentCounts[sentiment] = (sentimentCounts[sentiment] || 0) + 1;
					
					if (item.category) {
						categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
					}
					
					sourceCounts[item.source] = (sourceCounts[item.source] || 0) + 1;
					
					const priority = calculatePriority(item);
					priorityCounts[priority.level] = (priorityCounts[priority.level] || 0) + 1;
				}

				const insights = {
					totalFeedback: results.length,
					sentimentDistribution: sentimentCounts,
					priorityDistribution: priorityCounts,
					topCategories: Object.entries(categoryCounts)
						.sort(([,a]: any, [,b]: any) => b - a)
						.slice(0, 5),
					topSources: Object.entries(sourceCounts)
						.sort(([,a]: any, [,b]: any) => b - a)
						.slice(0, 5),
					urgentItems: results.filter((item: any) => 
						item.content.toLowerCase().includes('urgent') || 
						item.content.toLowerCase().includes('critical') ||
						item.content.includes('!!')
					).length
				};

				return new Response(JSON.stringify(insights), {
					headers: {
						'Content-Type': 'application/json',
						...corsHeaders
					}
				});
			} catch (error: any) {
				return new Response(JSON.stringify({ error: error.message }), {
					status: 500,
					headers: {
						'Content-Type': 'application/json',
						...corsHeaders
					}
				});
			}
		}

		if (url.pathname === '/api/actions' && request.method === 'GET') {
			try {
				const { results } = await env.DB.prepare(
					'SELECT * FROM feedback'
				).all();

				const analyzedFeedback = await Promise.all(
					results.map(async (item: any) => {
						if (!item.sentiment) {
							const analysis = await analyzeSentiment(item.content, env.AI);
							item.sentiment = analysis.sentiment;
						}
						return item;
					})
				);

				const actions = await generateActionItems(analyzedFeedback, env.AI);

				return new Response(JSON.stringify(actions), {
					headers: {
						'Content-Type': 'application/json',
						...corsHeaders
					}
				});
			} catch (error: any) {
				return new Response(JSON.stringify({ error: error.message }), {
					status: 500,
					headers: {
						'Content-Type': 'application/json',
						...corsHeaders
					}
				});
			}
		}

		return new Response('Not Found', { status: 404, headers: corsHeaders });
	},
};

function getHTML() {
	return `
<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>Feedback Analyzer Pro - Cloudflare PM Assignment</title>
	<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
	<style>
		* {
			margin: 0;
			padding: 0;
			box-sizing: border-box;
		}
		
		body {
			font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
			background: #0f172a;
			color: #e2e8f0;
			min-height: 100vh;
			padding: 40px 20px;
		}
		
		.container {
			max-width: 1400px;
			margin: 0 auto;
		}
		
		.hero {
			text-align: center;
			margin-bottom: 40px;
			padding: 30px 20px;
		}
		
		.hero h1 {
			font-size: 48px;
			font-weight: 900;
			background: linear-gradient(135deg, #667eea 0%, #764ba2 50%, #f093fb 100%);
			-webkit-background-clip: text;
			-webkit-text-fill-color: transparent;
			background-clip: text;
			margin-bottom: 12px;
			letter-spacing: -1px;
		}
		
		.hero p {
			font-size: 16px;
			color: #94a3b8;
			max-width: 700px;
			margin: 0 auto;
			font-weight: 500;
		}
		
		.stats-bar {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
			gap: 16px;
			margin-bottom: 50px;
			padding: 0 20px;
		}
		
		.quick-stat {
			background: #1e293b;
			border: 1px solid #334155;
			border-radius: 12px;
			padding: 20px;
			text-align: center;
			cursor: pointer;
			transition: all 0.3s;
		}
		
		.quick-stat:hover {
			background: #2d3748;
			border-color: #667eea;
			transform: translateY(-4px);
		}
		
		.quick-stat-label {
			font-size: 12px;
			color: #94a3b8;
			font-weight: 600;
			text-transform: uppercase;
			letter-spacing: 0.5px;
			margin-bottom: 8px;
		}
		
		.quick-stat-value {
			font-size: 32px;
			font-weight: 900;
			color: #667eea;
		}
		
		.dashboard-grid {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
			gap: 24px;
			padding: 0 20px;
		}
		
		@media (max-width: 768px) {
			.dashboard-grid {
				grid-template-columns: 1fr;
				gap: 16px;
				padding: 0 16px;
			}
		}
		
		.module-card {
			background: #1e293b;
			border: 1px solid #334155;
			border-radius: 16px;
			padding: 32px;
			cursor: pointer;
			transition: all 0.3s ease;
			position: relative;
			overflow: hidden;
		}
		
		.module-card::before {
			content: '';
			position: absolute;
			top: 0;
			left: 0;
			right: 0;
			height: 4px;
			background: linear-gradient(90deg, #667eea, #764ba2);
			opacity: 0;
			transition: opacity 0.3s;
		}
		
		.module-card:hover {
			background: #2d3748;
			border-color: #667eea;
			transform: translateY(-6px);
			box-shadow: 0 20px 40px rgba(102, 126, 234, 0.2);
		}
		
		.module-card:hover::before {
			opacity: 1;
		}
		
		.module-icon {
			font-size: 36px;
			margin-bottom: 16px;
			display: inline-block;
		}
		
		.module-title {
			font-size: 22px;
			font-weight: 700;
			color: #f1f5f9;
			margin-bottom: 12px;
		}
		
		.module-description {
			font-size: 15px;
			color: #94a3b8;
			line-height: 1.6;
			margin-bottom: 16px;
		}
		
		.module-badge {
			display: inline-block;
			padding: 6px 14px;
			background: rgba(102, 126, 234, 0.15);
			border: 1px solid rgba(102, 126, 234, 0.3);
			border-radius: 20px;
			font-size: 12px;
			font-weight: 700;
			color: #a5b4fc;
			text-transform: uppercase;
			letter-spacing: 0.5px;
		}
		
		.module-badge.alert {
			background: rgba(239, 68, 68, 0.15);
			border-color: rgba(239, 68, 68, 0.3);
			color: #fca5a5;
		}
		
		.section {
			display: none;
		}
		
		.section.active {
			display: block;
			animation: fadeIn 0.4s ease-out;
		}
		
		@keyframes fadeIn {
			from {
				opacity: 0;
				transform: translateY(20px);
			}
			to {
				opacity: 1;
				transform: translateY(0);
			}
		}
		
		.back-button {
			position: fixed;
			top: 30px;
			left: 30px;
			background: #1e293b;
			border: 1px solid #334155;
			color: #e2e8f0;
			padding: 12px 24px;
			border-radius: 10px;
			font-size: 14px;
			font-weight: 600;
			cursor: pointer;
			transition: all 0.3s;
			z-index: 1000;
			display: none;
		}
		
		@media (max-width: 768px) {
			.back-button {
				top: 16px;
				left: 16px;
				padding: 10px 18px;
				font-size: 13px;
			}
		}
		
		.back-button.show {
			display: block;
		}
		
		.back-button:hover {
			background: #2d3748;
			border-color: #667eea;
			transform: translateX(-4px);
		}
		
		.detail-header {
			background: #1e293b;
			border: 1px solid #334155;
			border-radius: 16px;
			padding: 40px;
			margin-bottom: 30px;
		}
		
		.detail-title {
			font-size: 36px;
			font-weight: 900;
			color: #f1f5f9;
			margin-bottom: 12px;
		}
		
		@media (max-width: 768px) {
			.detail-header {
				padding: 24px 20px;
			}
			
			.detail-title {
				font-size: 28px;
			}
			
			.detail-subtitle {
				font-size: 14px;
			}
		}
		
		.detail-subtitle {
			font-size: 16px;
			color: #94a3b8;
		}
		
		.content-card {
			background: #1e293b;
			border: 1px solid #334155;
			border-radius: 16px;
			padding: 32px;
			margin-bottom: 24px;
		}
		
		.content-title {
			font-size: 20px;
			font-weight: 700;
			color: #f1f5f9;
			margin-bottom: 20px;
		}
		
		.bar-chart {
			display: flex;
			flex-direction: column;
			gap: 20px;
		}
		
		.bar-item {
			display: flex;
			align-items: center;
			gap: 12px;
		}
		
		.bar-label {
			width: 140px;
			font-size: 14px;
			font-weight: 600;
			color: #cbd5e1;
			flex-shrink: 0;
		}
		
		@media (max-width: 768px) {
			.bar-item {
				flex-direction: column;
				align-items: flex-start;
				gap: 8px;
			}
			
			.bar-label {
				width: 100%;
				font-size: 13px;
			}
			
			.bar-container {
				width: 100%;
			}
		}
		
		.bar-container {
			flex: 1;
			height: 44px;
			background: #0f172a;
			border-radius: 12px;
			overflow: hidden;
			border: 1px solid #334155;
		}
		
		.bar-fill {
			height: 100%;
			display: flex;
			align-items: center;
			justify-content: flex-end;
			padding-right: 16px;
			font-size: 14px;
			font-weight: 800;
			color: white;
			transition: width 0.8s cubic-bezier(0.4, 0, 0.2, 1);
		}
		
		.bar-fill.high { background: linear-gradient(90deg, #dc2626, #ef4444); }
		.bar-fill.medium { background: linear-gradient(90deg, #d97706, #f59e0b); }
		.bar-fill.low { background: linear-gradient(90deg, #059669, #10b981); }
		.bar-fill.positive { background: linear-gradient(90deg, #059669, #10b981); }
		.bar-fill.negative { background: linear-gradient(90deg, #dc2626, #ef4444); }
		.bar-fill.neutral { background: linear-gradient(90deg, #4b5563, #6b7280); }
		
		.action-card {
			background: #0f172a;
			border: 1px solid #334155;
			border-radius: 12px;
			padding: 24px;
			margin-bottom: 16px;
			border-left: 4px solid #334155;
			transition: all 0.3s;
		}
		
		.action-card:hover {
			border-left-color: #667eea;
			transform: translateX(4px);
		}
		
		.action-card.high { border-left-color: #ef4444; }
		.action-card.medium { border-left-color: #f59e0b; }
		.action-card.low { border-left-color: #10b981; }
		
		.action-priority {
			display: inline-block;
			padding: 5px 12px;
			border-radius: 6px;
			font-size: 11px;
			font-weight: 700;
			text-transform: uppercase;
			letter-spacing: 0.5px;
			margin-bottom: 12px;
		}
		
		.action-priority.high { background: rgba(239, 68, 68, 0.2); color: #fca5a5; }
		.action-priority.medium { background: rgba(245, 158, 11, 0.2); color: #fcd34d; }
		.action-priority.low { background: rgba(16, 185, 129, 0.2); color: #6ee7b7; }
		
		.action-title {
			font-size: 16px;
			font-weight: 700;
			color: #f1f5f9;
			margin-bottom: 8px;
		}
		
		.action-detail {
			font-size: 14px;
			color: #94a3b8;
			margin-bottom: 12px;
		}
		
		.action-category {
			font-size: 12px;
			color: #64748b;
			font-weight: 600;
		}
		
		.feedback-item {
			background: #0f172a;
			border: 1px solid #334155;
			border-radius: 12px;
			padding: 24px;
			margin-bottom: 16px;
			transition: all 0.2s;
		}
		
		.feedback-item:hover {
			background: #1a2537;
			border-color: #667eea;
		}
		
		.feedback-header {
			display: flex;
			justify-content: space-between;
			align-items: center;
			margin-bottom: 12px;
		}
		
		.feedback-source {
			font-weight: 700;
			color: #a5b4fc;
			font-size: 14px;
		}
		
		.badges {
			display: flex;
			gap: 8px;
		}
		
		.priority-badge, .feedback-sentiment {
			padding: 5px 12px;
			border-radius: 8px;
			font-size: 11px;
			font-weight: 700;
			text-transform: uppercase;
			letter-spacing: 0.5px;
		}
		
		.priority-badge.high, .feedback-sentiment.negative {
			background: rgba(239, 68, 68, 0.2);
			color: #fca5a5;
		}
		
		.priority-badge.medium {
			background: rgba(245, 158, 11, 0.2);
			color: #fcd34d;
		}
		
		.priority-badge.low, .feedback-sentiment.positive {
			background: rgba(16, 185, 129, 0.2);
			color: #6ee7b7;
		}
		
		.feedback-sentiment.neutral {
			background: rgba(107, 114, 128, 0.2);
			color: #9ca3af;
		}
		
		.feedback-content {
			color: #cbd5e1;
			line-height: 1.7;
			margin-bottom: 12px;
			font-size: 15px;
		}
		
		.feedback-meta {
			display: flex;
			gap: 16px;
			font-size: 13px;
			color: #64748b;
			align-items: center;
		}
		
		.tag {
			display: inline-block;
			padding: 5px 12px;
			background: rgba(100, 116, 139, 0.2);
			border-radius: 8px;
			font-size: 12px;
			color: #94a3b8;
			font-weight: 600;
		}
		
		.insights-list {
			display: grid;
			gap: 16px;
		}
		
		.insight-item {
			background: rgba(102, 126, 234, 0.1);
			border: 1px solid rgba(102, 126, 234, 0.2);
			padding: 20px;
			border-radius: 12px;
			font-size: 14px;
			line-height: 1.7;
			color: #cbd5e1;
		}
		
		.search-bar {
			display: flex;
			gap: 12px;
			margin-bottom: 24px;
		}
		
		.search-input {
			flex: 1;
			padding: 14px 20px;
			background: #0f172a;
			border: 1px solid #334155;
			border-radius: 12px;
			color: #e2e8f0;
			font-size: 14px;
			transition: all 0.3s;
		}
		
		.search-input:focus {
			outline: none;
			border-color: #667eea;
			box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
		}
		
		.filter-select {
			padding: 14px 18px;
			background: #0f172a;
			border: 1px solid #334155;
			border-radius: 12px;
			color: #e2e8f0;
			font-size: 14px;
			cursor: pointer;
			transition: all 0.3s;
		}
		
		.filter-select:focus {
			outline: none;
			border-color: #667eea;
		}
		
		.loading {
			text-align: center;
			padding: 60px;
			color: #64748b;
			font-size: 16px;
		}
	</style>
</head>
<body>
	<button class="back-button" id="backBtn" onclick="showHome()">← Back to Home</button>
	
	<div class="container">
		<!-- HOME VIEW -->
		<div id="home" class="section active">
		<div class="hero">
			<h1>FeedbackIQ</h1>
			<p>AI-Powered Feedback Intelligence</p>
			<p style="font-size: 14px; color: #64748b; margin-top: 8px;">Powered by Cloudflare Workers, Workers AI, and D1 Database</p>
		</div>
			
			<div class="stats-bar" id="quickStats">
				<div class="quick-stat" onclick="showSection('feedback')">
					<div class="quick-stat-label">Total Feedback</div>
					<div class="quick-stat-value" id="totalCount">-</div>
				</div>
				<div class="quick-stat" onclick="showSection('actions')">
					<div class="quick-stat-label">Action Items</div>
					<div class="quick-stat-value" id="actionCount" style="color: #ef4444;">-</div>
				</div>
				<div class="quick-stat" onclick="showSection('priority')">
					<div class="quick-stat-label">High Priority</div>
					<div class="quick-stat-value" id="highCount" style="color: #f59e0b;">-</div>
				</div>
				<div class="quick-stat" onclick="showSection('sentiment')">
					<div class="quick-stat-label">Positive Rate</div>
					<div class="quick-stat-value" id="positiveRate" style="color: #10b981;">-</div>
				</div>
			</div>
			
			<div class="dashboard-grid">
				<div class="module-card" onclick="showSection('insights')">
					<div class="module-icon">🔍</div>
					<div class="module-title">Key Insights</div>
					<div class="module-description">AI-powered analysis revealing critical patterns, trends, and strategic opportunities from customer feedback data.</div>
					<span class="module-badge">Strategic Analysis</span>
				</div>
				
				<div class="module-card" onclick="showSection('actions')">
					<div class="module-icon">⚡</div>
					<div class="module-title">Action Items</div>
					<div class="module-description">Prioritized recommendations for immediate action, engineering coordination, and product planning based on feedback urgency.</div>
					<span class="module-badge alert">Requires Attention</span>
				</div>
				
				<div class="module-card" onclick="showSection('priority')">
					<div class="module-icon">🎯</div>
					<div class="module-title">Priority Analysis</div>
					<div class="module-description">Intelligent prioritization scoring system weighing urgency, sentiment, source credibility, and recency to surface critical items.</div>
					<span class="module-badge">Automated Scoring</span>
				</div>
				
				<div class="module-card" onclick="showSection('sentiment')">
					<div class="module-icon">😊</div>
					<div class="module-title">Sentiment Analysis</div>
					<div class="module-description">Real-time sentiment classification using Workers AI to understand customer satisfaction and emotional response patterns.</div>
					<span class="module-badge">AI-Powered</span>
				</div>
				
				<div class="module-card" onclick="showSection('feedback')">
					<div class="module-icon">💬</div>
					<div class="module-title">All Feedback</div>
					<div class="module-description">Complete feedback repository with advanced filtering, search capabilities, and detailed metadata for comprehensive analysis.</div>
					<span class="module-badge">Full Database</span>
				</div>
				
				<div class="module-card" onclick="showSection('categories')">
					<div class="module-icon">📊</div>
					<div class="module-title">Category Breakdown</div>
					<div class="module-description">Organized view of feedback by type—bugs, feature requests, UX improvements, and documentation gaps for focused action.</div>
					<span class="module-badge">Organized View</span>
				</div>
			</div>
		</div>
		
		<!-- INSIGHTS VIEW -->
		<div id="insights" class="section">
			<div class="detail-header">
				<div class="detail-title">Key Insights</div>
				<div class="detail-subtitle">Strategic patterns and opportunities identified from feedback analysis</div>
			</div>
			
			<div class="content-card">
				<div class="content-title">🔍 Strategic Insights</div>
				<div class="insights-list" id="insightsList">
					<div class="insight-item">Loading insights...</div>
				</div>
			</div>
		</div>
		
		<!-- ACTIONS VIEW -->
		<div id="actions" class="section">
			<div class="detail-header">
				<div class="detail-title">Recommended Actions</div>
				<div class="detail-subtitle">Prioritized next steps for product and engineering teams</div>
			</div>
			
			<div class="content-card">
				<div id="actionsContent">
					<div class="loading">Loading action items...</div>
				</div>
			</div>
		</div>
		
		<!-- PRIORITY VIEW -->
		<div id="priority" class="section">
			<div class="detail-header">
				<div class="detail-title">Priority Analysis</div>
				<div class="detail-subtitle">Feedback prioritization based on urgency, impact, and recency</div>
			</div>
			
			<div class="content-card">
				<div class="content-title">Priority Distribution</div>
				<div class="bar-chart" id="priorityChart">
					<div class="loading">Loading priority data...</div>
				</div>
			</div>
		</div>
		
		<!-- SENTIMENT VIEW -->
		<div id="sentiment" class="section">
			<div class="detail-header">
				<div class="detail-title">Sentiment Analysis</div>
				<div class="detail-subtitle">AI-powered emotional analysis of customer feedback</div>
			</div>
			
			<div class="content-card">
				<div class="content-title">Sentiment Distribution</div>
				<div class="bar-chart" id="sentimentChart">
					<div class="loading">Loading sentiment data...</div>
				</div>
			</div>
		</div>
		
		<!-- FEEDBACK VIEW -->
		<div id="feedback" class="section">
			<div class="detail-header">
				<div class="detail-title">All Feedback</div>
				<div class="detail-subtitle">Complete feedback history with advanced filtering</div>
			</div>
			
			<div class="search-bar">
				<input type="text" class="search-input" id="searchInput" placeholder="Search feedback by keyword, source, or category...">
				<select class="filter-select" id="filterSelect">
					<option value="all">All Feedback</option>
					<option value="high">High Priority Only</option>
					<option value="bugs">Bugs Only</option>
					<option value="features">Feature Requests Only</option>
					<option value="urgent">Urgent Items Only</option>
				</select>
			</div>
			
			<div id="feedbackList">
				<div class="loading">Loading feedback...</div>
			</div>
		</div>
		
		<!-- CATEGORIES VIEW -->
		<div id="categories" class="section">
			<div class="detail-header">
				<div class="detail-title">Category Breakdown</div>
				<div class="detail-subtitle">Feedback organized by type and theme</div>
			</div>
			
			<div class="content-card">
				<div class="content-title">Feedback by Category</div>
				<div id="categoriesContent">
					<div class="loading">Loading categories...</div>
				</div>
			</div>
		</div>
	</div>
	
	<script>
		let allFeedback = [];
		let insightsData = null;
		
		function showHome() {
			document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
			document.getElementById('home').classList.add('active');
			document.getElementById('backBtn').classList.remove('show');
		}
		
		function showSection(sectionId) {
			document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
			document.getElementById(sectionId).classList.add('active');
			document.getElementById('backBtn').classList.add('show');
			
			// Load section-specific data
			if (sectionId === 'insights') loadInsights();
			if (sectionId === 'actions') loadActions();
			if (sectionId === 'priority') loadPriority();
			if (sectionId === 'sentiment') loadSentiment();
			if (sectionId === 'feedback') loadFeedback();
			if (sectionId === 'categories') loadCategories();
		}
		
		async function loadQuickStats() {
			try {
				const [insightsRes, actionsRes] = await Promise.all([
					fetch('/api/insights'),
					fetch('/api/actions')
				]);
				
				const insights = await insightsRes.json();
				const actions = await actionsRes.json();
				
				insightsData = insights;
				
				document.getElementById('totalCount').textContent = insights.totalFeedback;
				document.getElementById('actionCount').textContent = actions.length;
				document.getElementById('highCount').textContent = insights.priorityDistribution.High;
				
				const positiveRate = ((insights.sentimentDistribution.positive / insights.totalFeedback) * 100).toFixed(0);
				document.getElementById('positiveRate').textContent = positiveRate + '%';
			} catch (error) {
				console.error('Failed to load quick stats:', error);
			}
		}
		
		async function loadInsights() {
			try {
				const response = await fetch('/api/insights');
				const data = await response.json();
				
				const bugCount = data.topCategories.find(([cat]) => cat === 'Bug')?.[1] || 0;
				const featureCount = data.topCategories.find(([cat]) => cat === 'Feature Request')?.[1] || 0;
				const docCount = data.topCategories.find(([cat]) => cat === 'Documentation')?.[1] || 0;
				
				const insights = [];
				
				if (data.priorityDistribution.High > 0) {
					insights.push(\`<strong>\${data.priorityDistribution.High} high-priority items</strong> require immediate attention from product and engineering teams - recommend daily standup review\`);
				}
				
				if (bugCount >= 2) {
					insights.push(\`<strong>\${bugCount} bug reports</strong> identified across multiple sources - schedule engineering triage meeting this week to assess severity and impact\`);
				}
				
				if (featureCount >= 3) {
					insights.push(\`<strong>\${featureCount} feature requests</strong> received with consistent themes - strong signal for Q2 roadmap consideration and customer demand validation\`);
				}
				
				if (docCount > 0) {
					insights.push(\`<strong>Documentation gaps identified</strong> - \${docCount} users reporting difficulties with product docs, suggesting need for documentation sprint or improved examples\`);
				}
				
				if (data.urgentItems > 0) {
					insights.push(\`<strong>\${data.urgentItems} urgent item(s)</strong> flagged with critical priority keywords - requires same-day response and escalation to on-call team\`);
				}
				
				const negativeRate = (data.sentimentDistribution.negative / data.totalFeedback * 100).toFixed(1);
				if (negativeRate > 30) {
					insights.push(\`<strong>\${negativeRate}% negative sentiment</strong> detected - consider launching customer satisfaction deep-dive and CSAT survey to understand root causes\`);
				}
				
				if (insights.length === 0) {
					insights.push('All feedback processed successfully - no critical issues detected at this time. Continue monitoring for emerging patterns.');
				}
				
				const insightsHTML = insights.map(insight => \`<div class="insight-item">\${insight}</div>\`).join('');
				document.getElementById('insightsList').innerHTML = insightsHTML;
			} catch (error) {
				console.error('Failed to load insights:', error);
			}
		}
		
		async function loadActions() {
			try {
				const response = await fetch('/api/actions');
				const actions = await response.json();
				
				if (actions.length === 0) {
					document.getElementById('actionsContent').innerHTML = '<div class="loading">No immediate actions required - all feedback is being monitored. Check back regularly for updates.</div>';
					return;
				}
				
				const actionsHTML = actions.map(action => \`
					<div class="action-card \${action.priority.toLowerCase()}">
						<span class="action-priority \${action.priority.toLowerCase()}">\${action.priority} Priority</span>
						<div class="action-title">\${action.action}</div>
						<div class="action-detail">\${action.detail}</div>
						<div class="action-category">📁 \${action.category}</div>
					</div>
				\`).join('');
				
				document.getElementById('actionsContent').innerHTML = actionsHTML;
			} catch (error) {
				console.error('Failed to load actions:', error);
			}
		}
		
		async function loadPriority() {
			if (!insightsData) {
				const response = await fetch('/api/insights');
				insightsData = await response.json();
			}
			
			const data = insightsData;
			const total = data.totalFeedback;
			
			const priorityHTML = \`
				<div class="bar-item">
					<div class="bar-label">High Priority</div>
					<div class="bar-container">
						<div class="bar-fill high" style="width: \${(data.priorityDistribution.High / total * 100)}%">
							<span>\${data.priorityDistribution.High} items</span>
						</div>
					</div>
				</div>
				<div class="bar-item">
					<div class="bar-label">Medium Priority</div>
					<div class="bar-container">
						<div class="bar-fill medium" style="width: \${(data.priorityDistribution.Medium / total * 100)}%">
							<span>\${data.priorityDistribution.Medium} items</span>
						</div>
					</div>
				</div>
				<div class="bar-item">
					<div class="bar-label">Low Priority</div>
					<div class="bar-container">
						<div class="bar-fill low" style="width: \${(data.priorityDistribution.Low / total * 100)}%">
							<span>\${data.priorityDistribution.Low} items</span>
						</div>
					</div>
				</div>
			\`;
			
			document.getElementById('priorityChart').innerHTML = priorityHTML;
		}
		
		async function loadSentiment() {
			if (!insightsData) {
				const response = await fetch('/api/insights');
				insightsData = await response.json();
			}
			
			const data = insightsData;
			const total = data.totalFeedback;
			
			const sentimentHTML = \`
				<div class="bar-item">
					<div class="bar-label">Positive</div>
					<div class="bar-container">
						<div class="bar-fill positive" style="width: \${(data.sentimentDistribution.positive / total * 100)}%">
							<span>\${data.sentimentDistribution.positive} items</span>
						</div>
					</div>
				</div>
				<div class="bar-item">
					<div class="bar-label">Negative</div>
					<div class="bar-container">
						<div class="bar-fill negative" style="width: \${(data.sentimentDistribution.negative / total * 100)}%">
							<span>\${data.sentimentDistribution.negative} items</span>
						</div>
					</div>
				</div>
				<div class="bar-item">
					<div class="bar-label">Neutral</div>
					<div class="bar-container">
						<div class="bar-fill neutral" style="width: \${(data.sentimentDistribution.neutral / total * 100)}%">
							<span>\${data.sentimentDistribution.neutral} items</span>
						</div>
					</div>
				</div>
			\`;
			
			document.getElementById('sentimentChart').innerHTML = sentimentHTML;
		}
		
		async function loadFeedback() {
			try {
				const response = await fetch('/api/feedback');
				const data = await response.json();
				allFeedback = data;
				
				displayFeedback(data);
			} catch (error) {
				console.error('Failed to load feedback:', error);
			}
		}
		
		function displayFeedback(data) {
			const feedbackHTML = data.map(item => \`
				<div class="feedback-item">
					<div class="feedback-header">
						<span class="feedback-source">\${item.source}</span>
						<div class="badges">
							<span class="priority-badge \${item.priority_level?.toLowerCase()}">\${item.priority_level || 'Medium'}</span>
							<span class="feedback-sentiment \${item.sentiment}">\${item.sentiment || 'neutral'}</span>
						</div>
					</div>
					<div class="feedback-content">\${item.content}</div>
					<div class="feedback-meta">
						<span class="tag">\${item.category || 'Uncategorized'}</span>
						<span>📅 \${new Date(item.created_at).toLocaleDateString()}</span>
						<span>⚡ Priority Score: \${item.priority_score || 50}/100</span>
					</div>
				</div>
			\`).join('');
			
			document.getElementById('feedbackList').innerHTML = feedbackHTML;
		}
		
		async function loadCategories() {
			if (!insightsData) {
				const response = await fetch('/api/insights');
				insightsData = await response.json();
			}
			
			const categoriesHTML = insightsData.topCategories.map(([cat, count]) => \`
				<div class="bar-item">
					<div class="bar-label">\${cat}</div>
					<div class="bar-container">
						<div class="bar-fill \${count >= 3 ? 'high' : count >= 2 ? 'medium' : 'low'}" style="width: \${(count / insightsData.totalFeedback * 100)}%">
							<span>\${count} items</span>
						</div>
					</div>
				</div>
			\`).join('');
			
			document.getElementById('categoriesContent').innerHTML = '<div class="bar-chart">' + categoriesHTML + '</div>';
		}
		
		// Search and filter
		document.getElementById('searchInput')?.addEventListener('input', (e) => {
			const searchTerm = e.target.value.toLowerCase();
			filterAndDisplay(searchTerm, document.getElementById('filterSelect').value);
		});
		
		document.getElementById('filterSelect')?.addEventListener('change', (e) => {
			const searchTerm = document.getElementById('searchInput').value.toLowerCase();
			filterAndDisplay(searchTerm, e.target.value);
		});
		
		function filterAndDisplay(searchTerm, filterType) {
			let filtered = allFeedback;
			
			if (searchTerm) {
				filtered = filtered.filter(item => 
					item.content.toLowerCase().includes(searchTerm) ||
					item.source.toLowerCase().includes(searchTerm) ||
					(item.category && item.category.toLowerCase().includes(searchTerm))
				);
			}
			
			switch(filterType) {
				case 'high':
					filtered = filtered.filter(item => item.priority_level === 'High');
					break;
				case 'bugs':
					filtered = filtered.filter(item => item.category === 'Bug');
					break;
				case 'features':
					filtered = filtered.filter(item => item.category === 'Feature Request');
					break;
				case 'urgent':
					filtered = filtered.filter(item => 
						item.content.toLowerCase().includes('urgent') || 
						item.content.toLowerCase().includes('critical')
					);
					break;
			}
			
			displayFeedback(filtered);
		}
		
		// Initialize
		window.addEventListener('DOMContentLoaded', () => {
			loadQuickStats();
		});
	</script>
</body>
</html>
	`;
}