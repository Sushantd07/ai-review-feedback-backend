require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const Review = require('./models/Review');
const { getFeedbackPrompt } = require('./prompts/feedbackPrompt');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());






mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch(err => console.error('MongoDB connection error:', err));

async function generateAIResponse(rating, reviewText) {
  if (!reviewText || reviewText.trim().length === 0) {
    return {
      userResponse: "Thank you for your rating. If you have a moment, we'd love to hear more details about your experience.",
      adminSummary: "Insufficient feedback provided",
      adminAction: "Request clarification"
    };
  }

  try {
    const prompt = getFeedbackPrompt(rating, reviewText);

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        "model": "google/gemini-2.0-flash-001",
        "messages": [
          {
            "role": "user",
            "content": prompt
          }
        ],
        "response_format": { "type": "json_object" }
      })
    });

    const data = await response.json();

    if (data.error) {
      throw new Error(JSON.stringify(data.error));
    }

    const text = data.choices[0].message.content;

    const parsed = JSON.parse(text);
    return parsed;

  } catch (err) {
    console.error("OpenRouter/AI failed:", err.message);
    return {
      userResponse: "Thank you for your feedback. We appreciate you taking the time to share your experience.",
      adminSummary: "AI processing failed",
      adminAction: "Manual review required"
    };
  }
}


app.post('/api/reviews', async (req, res) => {
  try {
    const { rating, text } = req.body;

    const aiResult = await generateAIResponse(rating, text);

    const newReview = new Review({
      rating,
      text,
      aiResponse: aiResult.userResponse,
      aiSummary: aiResult.adminSummary,
      aiAction: aiResult.adminAction
    });

    await newReview.save();
    res.status(201).json({
      aiResponse: aiResult.userResponse
    });

  } catch (error) {
    console.error("Detailed Server Error:", error);
    res.status(500).json({ error: error.message || 'Server error', details: error.toString() });
  }
});

app.get('/api/reviews', async (req, res) => {
  try {
    const reviews = await Review.find().sort({ createdAt: -1 });
    res.json(reviews);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
