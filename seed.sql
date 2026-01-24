-- Sample customer feedback with pre-calculated sentiment from Workers AI
INSERT INTO feedback (source, content, category, sentiment, sentiment_score) VALUES 
('Discord #support', 'The API response time has increased to 500ms. This is affecting our production app. Need help urgently!', 'Performance', 'negative', 0.92),
('GitHub Issue #234', 'Love the new dashboard redesign! The navigation is much cleaner. Would be perfect with dark mode support.', 'UX', 'positive', 0.95),
('Support Ticket', 'Documentation for Workers AI is missing examples for sentiment analysis. Spent 2 hours figuring it out.', 'Documentation', 'negative', 0.78),
('Twitter @user123', 'Your CDN is amazing! Cut our load times by 60%. Best decision we made this year.', 'Performance', 'positive', 0.98),
('Discord #feedback', 'The D1 database query limits are too restrictive for our use case. Can we get an upgrade option?', 'Feature Request', 'neutral', 0.62),
('Support Ticket', 'Billing dashboard shows incorrect usage metrics. Numbers don''t match our logs.', 'Bug', 'negative', 0.85),
('GitHub Issue #567', 'WebSocket support in Workers would be game-changing for our real-time app.', 'Feature Request', 'positive', 0.88),
('Email', 'The Wrangler CLI is intuitive and well-designed. Deployment was seamless!', 'Developer Experience', 'positive', 0.94),
('Discord #support', 'Getting 502 errors from our Worker. Started happening after today''s deploy. Please advise.', 'Bug', 'negative', 0.89),
('Support Ticket', 'Enterprise support team was incredibly helpful. Resolved our issue in under 30 minutes.', 'Support', 'positive', 0.96),
('Twitter @developer', 'Why is there no built-in rate limiting for Workers? Having to roll our own solution.', 'Feature Request', 'negative', 0.71),
('GitHub Issue #789', 'The Cloudflare Dashboard mobile experience needs work. Hard to navigate on phone.', 'UX', 'neutral', 0.58);