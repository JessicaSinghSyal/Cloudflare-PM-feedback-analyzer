-- Sample customer feedback from various sources
INSERT INTO feedback (source, content, category) VALUES 
('Discord #support', 'The API response time has increased to 500ms. This is affecting our production app. Need help urgently!', 'Performance'),
('GitHub Issue #234', 'Love the new dashboard redesign! The navigation is much cleaner. Would be perfect with dark mode support.', 'UX'),
('Support Ticket', 'Documentation for Workers AI is missing examples for sentiment analysis. Spent 2 hours figuring it out.', 'Documentation'),
('Twitter @user123', 'Your CDN is amazing! Cut our load times by 60%. Best decision we made this year.', 'Performance'),
('Discord #feedback', 'The D1 database query limits are too restrictive for our use case. Can we get an upgrade option?', 'Feature Request'),
('Support Ticket', 'Billing dashboard shows incorrect usage metrics. Numbers don''t match our logs.', 'Bug'),
('GitHub Issue #567', 'WebSocket support in Workers would be game-changing for our real-time app.', 'Feature Request'),
('Email', 'The Wrangler CLI is intuitive and well-designed. Deployment was seamless!', 'Developer Experience'),
('Discord #support', 'Getting 502 errors from our Worker. Started happening after today''s deploy. Please advise.', 'Bug'),
('Support Ticket', 'Enterprise support team was incredibly helpful. Resolved our issue in under 30 minutes.', 'Support'),
('Twitter @developer', 'Why is there no built-in rate limiting for Workers? Having to roll our own solution.', 'Feature Request'),
('GitHub Issue #789', 'The Cloudflare Dashboard mobile experience needs work. Hard to navigate on phone.', 'UX');