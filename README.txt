Faculty Workload Distributor (Gemini Flash 2.0) - Chrome Extension

1) Paste your Gemini API key
- Open chrome-extension-gemini-workload/background.js
- Find: const GEMINI_API_KEY = 'YOUR_API_KEY_HERE';
- Replace YOUR_API_KEY_HERE with your key from Google AI Studio
  (https://aistudio.google.com/)

2) Load in Chrome (Developer Mode)
- Open Chrome
- Go to chrome://extensions
- Enable "Developer mode" (top-right)
- Click "Load unpacked"
- Select the folder: chrome-extension-gemini-workload

3) Open the full-page UI
- Click the extension's toolbar icon; it opens a new tab with the app page.

4) Use the app
- Add faculty rows with Name, Designation (dropdown), Specializations (multi-select), Other specializations, and Previous courses.
- Add courses with Course name and Weekly hours (dropdown).
- Click "Generate Workload Distribution" to send data to Gemini and view the table of assignments.

Notes
- This uses the Google Generative Language API v1beta with model "gemini-2.0-flash".
- For production, consider a proxy server to avoid exposing your API key.
- The extension relies on Gemini for decisions; no hardcoded assignment rules.
