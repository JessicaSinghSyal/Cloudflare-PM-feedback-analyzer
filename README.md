# Feedback Analyzer Dashboard

A production-ready feedback analysis tool built for the Cloudflare PM Internship assignment. Aggregates customer feedback from multiple sources and uses AI to extract sentiment and themes.

## 🚀 Live Demo

**Deployed URL**: https://feedback-analyzer.jessicasinghsyalinternship.workers.dev

## 🏗️ Architecture

This project uses 3 Cloudflare Developer Platform products:

### 1. **Cloudflare Workers**
- Serverless compute platform hosting the entire application
- Handles HTTP requests and API routes
- Edge deployment for global low-latency access

### 2. **Workers AI**
- Sentiment analysis using `@cf/huggingface/distilbert-sst-2-int8`
- No external API calls - all AI runs on Cloudflare's network
- Processes feedback in real-time

### 3. **D1 Database**
- Serverless SQL database storing feedback entries
- Indexed for fast time-based queries
- Fully managed with automatic backups

## 📊 Features

- **Real-time Sentiment Analysis**: Automatically classifies feedback as positive, negative, or neutral
- **Aggregated Insights**: Dashboard showing sentiment distribution, top categories, and urgent items
- **Source Tracking**: Aggregates feedback from Discord, GitHub, Support, Twitter, etc.
- **Visual Dashboard**: Clean, responsive interface for PM decision-making
- **Mock Data**: 12 realistic feedback scenarios across different sources

## 🛠️ Technical Implementation

### Data Flow