export interface Env {
	AI: Ai;
	DB: D1Database;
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
				}

				const insights = {
					totalFeedback: results.length,
					sentimentDistribution: sentimentCounts,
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
	<title>Feedback Analyzer - Cloudflare PM Assignment</title>
	<style>
		* {
			margin: 0;
			padding: 0;
			box-sizing: border-box;
		}
		
		body {
			font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
			background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
			min-height: 100vh;
			padding: 20px;
		}
		
		.container {
			max-width: 1200px;
			margin: 0 auto;
		}
		
		.header {
			background: white;
			padding: 30px;
			border-radius: 12px;
			box-shadow: 0 4px 6px rgba(0,0,0,0.1);
			margin-bottom: 30px;
		}
		
		.header h1 {
			color: #333;
			margin-bottom: 10px;
			font-size: 32px;
		}
		
		.header p {
			color: #666;
			font-size: 16px;
		}
		
		.insights-grid {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
			gap: 20px;
			margin-bottom: 30px;
		}
		
		.insight-card {
			background: white;
			padding: 25px;
			border-radius: 12px;
			box-shadow: 0 4px 6px rgba(0,0,0,0.1);
		}
		
		.insight-card h3 {
			color: #667eea;
			font-size: 14px;
			text-transform: uppercase;
			letter-spacing: 1px;
			margin-bottom: 10px;
		}
		
		.insight-card .value {
			font-size: 36px;
			font-weight: bold;
			color: #333;
		}
		
		.sentiment-bars {
			margin-top: 15px;
		}
		
		.sentiment-bar {
			display: flex;
			align-items: center;
			margin-bottom: 10px;
		}
		
		.sentiment-label {
			width: 80px;
			font-size: 14px;
			color: #666;
		}
		
		.bar-container {
			flex: 1;
			height: 24px;
			background: #f0f0f0;
			border-radius: 12px;
			overflow: hidden;
		}
		
		.bar-fill {
			height: 100%;
			border-radius: 12px;
			transition: width 0.5s ease;
		}
		
		.bar-fill.positive { background: #10b981; }
		.bar-fill.negative { background: #ef4444; }
		.bar-fill.neutral { background: #6b7280; }
		
		.feedback-list {
			background: white;
			border-radius: 12px;
			box-shadow: 0 4px 6px rgba(0,0,0,0.1);
			overflow: hidden;
		}
		
		.feedback-list h2 {
			padding: 25px;
			background: #f9fafb;
			border-bottom: 1px solid #e5e7eb;
			color: #333;
		}
		
		.feedback-item {
			padding: 20px 25px;
			border-bottom: 1px solid #e5e7eb;
		}
		
		.feedback-item:last-child {
			border-bottom: none;
		}
		
		.feedback-header {
			display: flex;
			justify-content: space-between;
			align-items: center;
			margin-bottom: 10px;
		}
		
		.feedback-source {
			font-weight: 600;
			color: #667eea;
			font-size: 14px;
		}
		
		.feedback-sentiment {
			padding: 4px 12px;
			border-radius: 12px;
			font-size: 12px;
			font-weight: 600;
			text-transform: uppercase;
		}
		
		.feedback-sentiment.positive {
			background: #d1fae5;
			color: #065f46;
		}
		
		.feedback-sentiment.negative {
			background: #fee2e2;
			color: #991b1b;
		}
		
		.feedback-sentiment.neutral {
			background: #e5e7eb;
			color: #374151;
		}
		
		.feedback-content {
			color: #374151;
			line-height: 1.6;
			margin-bottom: 10px;
		}
		
		.feedback-meta {
			display: flex;
			gap: 15px;
			font-size: 13px;
			color: #9ca3af;
		}
		
		.loading {
			text-align: center;
			padding: 60px;
			color: white;
			font-size: 18px;
		}
		
		.tag {
			display: inline-block;
			padding: 4px 10px;
			background: #f3f4f6;
			border-radius: 6px;
			font-size: 12px;
			color: #6b7280;
			font-weight: 500;
		}
	</style>
</head>
<body>
	<div class="container">
		<div class="header">
			<h1>📊 Feedback Analyzer Dashboard</h1>
			<p>Powered by Cloudflare Workers, Workers AI, and D1 Database</p>
		</div>
		
		<div id="insights" class="insights-grid">
			<div class="loading">Loading insights...</div>
		</div>
		
		<div id="feedback" class="feedback-list">
			<div class="loading">Loading feedback...</div>
		</div>
	</div>
	
	<script>
		async function loadInsights() {
			try {
				const response = await fetch('/api/insights');
				const data = await response.json();
				
				const insightsHTML = \`
					<div class="insight-card">
						<h3>Total Feedback</h3>
						<div class="value">\${data.totalFeedback}</div>
					</div>
					<div class="insight-card">
						<h3>Urgent Items</h3>
						<div class="value" style="color: #ef4444;">\${data.urgentItems}</div>
					</div>
					<div class="insight-card">
						<h3>Sentiment Distribution</h3>
						<div class="sentiment-bars">
							<div class="sentiment-bar">
								<span class="sentiment-label">Positive</span>
								<div class="bar-container">
									<div class="bar-fill positive" style="width: \${(data.sentimentDistribution.positive / data.totalFeedback * 100)}%"></div>
								</div>
							</div>
							<div class="sentiment-bar">
								<span class="sentiment-label">Negative</span>
								<div class="bar-container">
									<div class="bar-fill negative" style="width: \${(data.sentimentDistribution.negative / data.totalFeedback * 100)}%"></div>
								</div>
							</div>
							<div class="sentiment-bar">
								<span class="sentiment-label">Neutral</span>
								<div class="bar-container">
									<div class="bar-fill neutral" style="width: \${(data.sentimentDistribution.neutral / data.totalFeedback * 100)}%"></div>
								</div>
							</div>
						</div>
					</div>
					<div class="insight-card">
						<h3>Top Categories</h3>
						\${data.topCategories.map(([cat, count]) => \`
							<div style="margin: 8px 0;">
								<span class="tag">\${cat}</span>
								<span style="margin-left: 8px; color: #667eea; font-weight: 600;">\${count}</span>
							</div>
						\`).join('')}
					</div>
				\`;
				
				document.getElementById('insights').innerHTML = insightsHTML;
			} catch (error) {
				document.getElementById('insights').innerHTML = '<div class="loading">Error loading insights</div>';
			}
		}
		
		async function loadFeedback() {
			try {
				const response = await fetch('/api/feedback');
				const data = await response.json();
				
				const feedbackHTML = \`
					<h2>Recent Feedback (\${data.length} items)</h2>
					\${data.map(item => \`
						<div class="feedback-item">
							<div class="feedback-header">
								<span class="feedback-source">\${item.source}</span>
								<span class="feedback-sentiment \${item.sentiment}">\${item.sentiment || 'analyzing...'}</span>
							</div>
							<div class="feedback-content">\${item.content}</div>
							<div class="feedback-meta">
								<span class="tag">\${item.category || 'Uncategorized'}</span>
								<span>\${new Date(item.created_at).toLocaleDateString()}</span>
							</div>
						</div>
					\`).join('')}
				\`;
				
				document.getElementById('feedback').innerHTML = feedbackHTML;
			} catch (error) {
				document.getElementById('feedback').innerHTML = '<div class="loading">Error loading feedback</div>';
			}
		}
		
		window.addEventListener('DOMContentLoaded', () => {
			loadInsights();
			loadFeedback();
		});
	</script>
</body>
</html>
	`;
}