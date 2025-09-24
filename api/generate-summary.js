// This file should be placed in the `api` directory of your project.
// Vercel will automatically detect this as a serverless function.

// This function will act as a secure proxy to the Google Gemini API.
export default async function handler(req, res) {
    // We only accept POST requests
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    // Securely get the API key from environment variables
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return res.status(500).json({ error: 'API key not configured on the server.' });
    }

    const { action, data } = req.body;

    let systemPrompt, userQuery;

    if (action === 'generate') {
        systemPrompt = `You are an expert HR analyst and recruitment assistant for Palo Alto Networks. Your task is to synthesize raw interview feedback into a concise, actionable summary for a hiring committee and to flag any potential concerns. Analyze the provided information and generate a response in a clean JSON format.`;
        userQuery = `
            Here is the information for a candidate:
            - Candidate Name: "${data.candidateName}"
            - Job Spec Hyperlink: "${data.jobSpecLink}"
            - Executive Summary of the Role: "${data.executiveSummary}"
            - Areas of Focus for the Role: "${data.areasOfFocus}"
            - Raw Interview Feedback from multiple interviewers: "${data.interviewFeedback}"

            Based on all this information, provide the following in a JSON object with two keys: "summary" and "criticalFeedback":
            1.  "summary": A detailed analysis of the candidate's performance against the key requirements. Structure this as a single string. Start with a brief introductory sentence. Then, create a bullet point for each of the "Areas of Focus", analyzing the interview feedback specifically related to that characteristic. Use markdown for bullet points (e.g., "- Area of Focus: [Analysis of feedback]").
            2.  "criticalFeedback": An array of strings. Each string should be a direct quote or a succinct summary of a piece of critical, negative, or developmental feedback mentioned in the interviews. If there is no such feedback, return an empty array.
        `;
    } else if (action === 'refine') {
        systemPrompt = `You are an expert HR analyst. You previously generated a summary of interview feedback. The hiring manager now wants to refine it. Your task is to provide a new, updated summary based on the refinement request. The output must be a single JSON object with one key: "newSummary". The value should be the updated summary string, maintaining the same bullet-point format as before.`;
        userQuery = `
            Here is the original context:
            - Candidate Name: "${data.candidateName}"
            - Job Spec Hyperlink: "${data.jobSpecLink}"
            - Executive Summary of the Role: "${data.executiveSummary}"
            - Areas of Focus for the Role: "${data.areasOfFocus}"
            - Raw Interview Feedback: "${data.interviewFeedback}"
            
            Here is the summary you previously generated:
            "${data.summary}"

            Here is the refinement request from the user:
            "${data.refinementPrompt}"

            Please provide the refined summary based on this request.
        `;
    } else {
        return res.status(400).json({ error: 'Invalid action specified.' });
    }

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
    const payload = {
        contents: [{ parts: [{ text: userQuery }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
    };

    try {
        const geminiResponse = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });

        if (!geminiResponse.ok) {
            const errorText = await geminiResponse.text();
            console.error('Gemini API Error:', errorText);
            return res.status(geminiResponse.status).json({ error: `Gemini API call failed: ${errorText}` });
        }

        const result = await geminiResponse.json();
        const text = result.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!text) {
            return res.status(500).json({ error: "No content received from the API." });
        }

        const cleanedText = text.replace(/```json|```/g, '').trim();
        const parsedData = JSON.parse(cleanedText);

        res.status(200).json(parsedData);

    } catch (error) {
        console.error('Error in serverless function:', error);
        res.status(500).json({ error: 'An internal server error occurred.' });
    }
}

