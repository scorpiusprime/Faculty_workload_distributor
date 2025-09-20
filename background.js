// background.js (service worker)
// NOTE: Replace YOUR_API_KEY_HERE with your actual Gemini API key from Google AI Studio, or save it in the UI.

let GEMINI_API_KEY = 'YOUR_API_KEY_HERE';
const GEMINI_MODEL = 'gemini-2.0-flash';

function buildGeminiUrl(key) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${key}`;
}

chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('page.html');
  await chrome.tabs.create({ url });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'GENERATE_WORKLOAD') {
    handleGenerate(message)
      .then(data => sendResponse({ ok: true, assignments: data }))
      .catch(err => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
    return true;
  }
  if (message && message.type === 'EXTRACT_FROM_FILE') {
    handleExtract(message)
      .then(data => sendResponse({ ok: true, ...data }))
      .catch(err => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
    return true;
  }
  if (message && message.type === 'EXTRACT_FROM_TEXT') {
    handleExtractFromText(message)
      .then(data => sendResponse({ ok: true, ...data }))
      .catch(err => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
    return true;
  }
});

async function getEffectiveApiKey(inlineKey) {
  if (inlineKey && inlineKey.trim()) return inlineKey.trim();
  try {
    const stored = await chrome.storage?.sync?.get?.(['geminiApiKey']);
    if (stored && stored.geminiApiKey) return stored.geminiApiKey;
  } catch (_) {}
  return GEMINI_API_KEY;
}

async function handleExtract(payload) {
  const { fileName = 'upload', fileBase64, mimeType = 'application/octet-stream', apiKey: inlineKey } = payload || {};
  const key = await getEffectiveApiKey(inlineKey);
  if (!key || key === 'YOUR_API_KEY_HERE') throw new Error('No API key set. Please paste your Gemini API key and click Save key.');
  
  // Check if this is an Excel file - if so, ask user to convert to CSV
  const isExcelFile = mimeType.includes('spreadsheet') || mimeType.includes('excel') || 
                     (payload && payload.fileName && (payload.fileName.toLowerCase().endsWith('.xlsx') || payload.fileName.toLowerCase().endsWith('.xls')));
  
  if (isExcelFile) {
    throw new Error('Excel files (.xlsx/.xls) are not supported. Please save your Excel file as CSV format and try again. You can do this by opening the file in Excel and choosing "Save As" > "CSV (Comma delimited)".');
  }

  // For supported file types (CSV, TSV, etc.), use text-based extraction
  const GEMINI_URL = buildGeminiUrl(key);

  const systemInstruction = `You extract academic scheduling data from arbitrary text/CSV content.
Infer and return structured JSON even if the format is messy.

IMPORTANT DISTINCTIONS:
- FACULTY NAMES: Human names (e.g., "Dr. Sarah Johnson", "Michael Chen", "Prof. Emily Rodriguez") - these are people who teach
- COURSE NAMES: Academic subjects/topics (e.g., "Calculus I", "Linear Algebra", "Data Structures", "Machine Learning") - these are classes/subjects

Recognize:
- COURSES: Academic subject names with hours, category (core/elective), and sections
- FACULTY: Human names with designations (Professor, Associate Professor, etc.), specializations, and previous courses they taught
- CAPACITIES: Maximum weekly hours per designation
- NOTES: Any additional constraints or information

Do NOT confuse course names with faculty names. Course names are academic subjects, faculty names are people.`;

  const schema = {
    type: 'object',
    properties: {
      courses: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            course: { type: 'string', description: 'Academic subject name like "Calculus I", "Data Structures", "Machine Learning"' },
            hours: { type: 'number' },
            sections: { type: 'number' },
            category: { type: 'string', description: 'Either "Core" or "Elective"' }
          },
          required: ['course']
        }
      },
      faculty: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Human name like "Dr. Sarah Johnson", "Michael Chen", "Prof. Emily Rodriguez"' },
            designation: { type: 'string', description: 'Job title like "Professor", "Associate Professor", "Assistant Professor", "Lecturer"' },
            specializations: { type: 'array', items: { type: 'string' } },
            previousCourses: { type: 'array', items: { type: 'string' } }
          },
          required: ['name']
        }
      },
      capacities: {
        type: 'object'
      },
      notes: { type: 'string' }
    }
  };

  // For supported files, try to decode and send as text
  let fileContent = '';
  try {
    // Try to decode base64 to text (for CSV/TSV files)
    const binaryString = atob(fileBase64);
    fileContent = binaryString;
  } catch (e) {
    throw new Error('Unable to process file. Please ensure it is a valid CSV or text file.');
  }

  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: systemInstruction },
          { text: 'Return only valid JSON matching this schema:' },
          { text: JSON.stringify(schema) },
          { text: `File: ${fileName}` },
          { text: fileContent }
        ]
      }
    ]
  };

  const res = await fetch(GEMINI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`Gemini API error (${res.status}): ${t || res.statusText}`);
  }
  const data = await res.json();
  const text = extractText(data);
  const parsed = safeJsonParse(text) || {};
  return {
    courses: Array.isArray(parsed.courses) ? parsed.courses : [],
    faculty: Array.isArray(parsed.faculty) ? parsed.faculty : [],
    capacities: typeof parsed.capacities === 'object' && parsed.capacities ? parsed.capacities : {},
    notes: typeof parsed.notes === 'string' ? parsed.notes : ''
  };
}

async function handleGenerate(payload) {
  const { faculty = [], courses = [], capacities = {}, notes = '', apiKey: inlineKey } = payload || {};
  const key = await getEffectiveApiKey(inlineKey);
  if (!key || key === 'YOUR_API_KEY_HERE') {
    throw new Error('No API key set. Please paste your Gemini API key and click Save key.');
  }
  const GEMINI_URL = buildGeminiUrl(key);

  const systemInstruction = `You are an expert academic scheduler. Assign courses to faculty fairly and thoughtfully.
Rules:
- Prefer lighter loads for senior designations: Professor < Associate Professor < Assistant Professor in total hours.
- Strongly prioritize specialization matches; secondarily consider previous teaching history (the faculty input includes a list of previously taught courses chosen from the course list).
- CRITICAL: Each course has a 'sections' field indicating how many parallel batches need teaching. You can assign DIFFERENT sections of the SAME course to DIFFERENT faculty members to ensure equal distribution. For example: if "Calculus I" has 3 hours and 2 sections, you can assign Section 1 to Faculty A (3 hours) and Section 2 to Faculty B (3 hours), rather than giving both sections to one faculty (6 hours).
- Course objects may include a category field (Core or Elective). Use it only as additional context; do not bias unfairly against either category.
- Respect the maximum weekly workload per designation if provided (capacities). Do not assign a faculty member beyond their designation's maximum.
- Also respect any user-provided notes/constraints if feasible.
- EQUAL WORKLOAD DISTRIBUTION: Among faculty with the SAME designation, distribute workload as evenly as possible. Avoid overloading one faculty while leaving others with zero or very low hours. The goal is to have similar total hours for all faculty within each designation level.
- COURSE SPLITTING: When a course has multiple sections, you MUST split them among different faculty members rather than assigning all sections to one person. This ensures fair distribution and prevents overloading.
- Balance total hours across faculty while meeting course hour requirements.
- If multiple faculty are suitable, spread courses to balance workloads.
- If a course cannot be assigned perfectly, assign to the next best match and note it implicitly in balancing.
- OUTPUT FORMAT: Organize the results by faculty designation. Create separate groups for each designation level (Professor, Associate Professor, Assistant Professor, Lecturer).
- COURSE LISTING: In the "assignedCourses" field, list each course on a separate line (one course per line) for better readability.
- Output strictly valid JSON following the schema. Do not include explanations, comments, or extra keys.`;

  const schema = {
    type: 'object',
    properties: {
      assignments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            designation: { type: 'string' },
            assignedCourses: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  course: { type: 'string', description: 'Course name - each course should be listed separately' },
                  hours: { type: 'number' }
                },
                required: ['course', 'hours']
              }
            },
            totalHours: { type: 'number' },
            remainingCapacity: { type: 'number' }
          },
          required: ['name', 'designation', 'assignedCourses', 'totalHours', 'remainingCapacity']
        }
      }
    },
    required: ['assignments']
  };

  const userPrompt = {
    role: 'user',
    parts: [
      { text: systemInstruction },
      { text: 'IMPORTANT CALCULATION RULE: For each course assignment, multiply the course hours by the number of sections to get the total teaching load. Example: Course "Math 101" with 3 hours and 2 sections = 6 total hours of teaching load.' },
      { text: 'WORKLOAD BALANCING RULE: Ensure faculty with the same designation have similar total hours. For example, if you have 3 Assistant Professors, they should all have roughly the same teaching load (within 2-3 hours of each other). Do not assign 15 hours to one Assistant Professor while leaving another with 0 hours.' },
      { text: 'COURSE SPLITTING RULE: When a course has multiple sections, split them among different faculty. Example: "Calculus I" with 3 hours and 2 sections should be assigned as: Faculty A gets "Calculus I" (3 hours) and Faculty B gets "Calculus I" (3 hours), NOT Faculty A gets "Calculus I" (6 hours) and Faculty B gets nothing.' },
      { text: 'OUTPUT FORMAT REQUIREMENTS: 1) Group faculty by designation (all Professors together, then Associate Professors, etc.). 2) In assignedCourses, list each course as a separate object - do not combine multiple courses into one string. 3) Each course should be clearly separated for easy reading.' },
      { text: 'Designation capacities (max hours per week):' },
      { text: JSON.stringify(capacities, null, 2) },
      { text: 'User notes/constraints (free text):' },
      { text: String(notes || '') },
      { text: 'Faculty list (JSON):' },
      { text: JSON.stringify(faculty, null, 2) },
      { text: 'Courses list (JSON):' },
      { text: JSON.stringify(courses, null, 2) },
      { text: 'Return only JSON matching this schema:' },
      { text: JSON.stringify(schema) }
    ]
  };

  const body = {
    contents: [userPrompt]
  };

  const res = await fetch(GEMINI_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Gemini API error (${res.status}): ${text || res.statusText}`);
  }

  const data = await res.json();
  const text = extractText(data);
  const parsed = safeJsonParse(text);
  if (!parsed || !Array.isArray(parsed.assignments)) {
    throw new Error('Model did not return expected JSON with assignments.');
  }
  return parsed.assignments;
}

async function handleExtractFromText(payload) {
  const { text = '', apiKey: inlineKey } = payload || {};
  const key = await getEffectiveApiKey(inlineKey);
  if (!key || key === 'YOUR_API_KEY_HERE') throw new Error('No API key set. Please paste your Gemini API key and click Save key.');
  const GEMINI_URL = buildGeminiUrl(key);

  const systemInstruction = `You extract academic scheduling data from arbitrary plain text/CSV.
Infer and return structured JSON even if the format is messy.

IMPORTANT DISTINCTIONS:
- FACULTY NAMES: Human names (e.g., "Dr. Sarah Johnson", "Michael Chen", "Prof. Emily Rodriguez") - these are people who teach
- COURSE NAMES: Academic subjects/topics (e.g., "Calculus I", "Linear Algebra", "Data Structures", "Machine Learning") - these are classes/subjects

Recognize:
- COURSES: Academic subject names with hours, category (core/elective), and sections
- FACULTY: Human names with designations (Professor, Associate Professor, etc.), specializations, and previous courses they taught
- CAPACITIES: Maximum weekly hours per designation
- NOTES: Any additional constraints or information

Do NOT confuse course names with faculty names. Course names are academic subjects, faculty names are people.`;

  const schema = {
    type: 'object',
    properties: {
      courses: { type: 'array', items: { type: 'object', properties: { course: { type: 'string', description: 'Academic subject name like "Calculus I", "Data Structures", "Machine Learning"' }, hours: { type: 'number' }, sections: { type: 'number' }, category: { type: 'string', description: 'Either "Core" or "Elective"' } } } },
      faculty: { type: 'array', items: { type: 'object', properties: { name: { type: 'string', description: 'Human name like "Dr. Sarah Johnson", "Michael Chen", "Prof. Emily Rodriguez"' }, designation: { type: 'string', description: 'Job title like "Professor", "Associate Professor", "Assistant Professor", "Lecturer"' }, specializations: { type: 'array', items: { type: 'string' } }, previousCourses: { type: 'array', items: { type: 'string' } } } } },
      capacities: { type: 'object' },
      notes: { type: 'string' }
    }
  };

  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: systemInstruction },
          { text: 'Return only valid JSON matching this schema:' },
          { text: JSON.stringify(schema) },
          { text }
        ]
      }
    ]
  };

  const res = await fetch(GEMINI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`Gemini API error (${res.status}): ${t || res.statusText}`);
  }
  const data = await res.json();
  const outText = extractText(data);
  const parsed = safeJsonParse(outText) || {};
  return {
    courses: Array.isArray(parsed.courses) ? parsed.courses : [],
    faculty: Array.isArray(parsed.faculty) ? parsed.faculty : [],
    capacities: typeof parsed.capacities === 'object' && parsed.capacities ? parsed.capacities : {},
    notes: typeof parsed.notes === 'string' ? parsed.notes : ''
  };
}

function extractText(apiResponse) {
  try {
    const candidates = apiResponse.candidates || [];
    for (const c of candidates) {
      const parts = (((c || {}).content || {}).parts) || [];
      for (const p of parts) {
        if (typeof p.text === 'string') return p.text;
      }
    }
    return JSON.stringify(apiResponse);
  } catch (e) {
    return '';
  }
}

function safeJsonParse(str) {
  if (!str || typeof str !== 'string') return null;
  const trimmed = str.trim();
  const fenced = trimmed.match(/```(?:json)?([\s\S]*?)```/i);
  const content = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(content);
  } catch (e) {
    try {
      const cleaned = content
        .replace(/\u201c|\u201d|\u2019|\u2018/g, '"')
        .replace(/,\s*}/g, '}')
        .replace(/,\s*]/g, ']');
      return JSON.parse(cleaned);
    } catch (_) {
      return null;
    }
  }
}
