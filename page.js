(function() {
  const resultEl = document.getElementById('result');
  const addFacultyBtn = document.getElementById('addFaculty');
  const addCoreCourseBtn = document.getElementById('addCoreCourse');
  const addElectiveCourseBtn = document.getElementById('addElectiveCourse');
  const generateBtn = document.getElementById('generateBtn');
  const themeSelect = document.getElementById('themeSelect');

  const apiKeyInput = document.getElementById('apiKeyInput');
  const saveApiKeyBtn = document.getElementById('saveApiKeyBtn');

  const dataFileInput = document.getElementById('dataFileInput');
  const extractBtn = document.getElementById('extractBtn');
  const fileList = document.getElementById('fileList');
  const selectedFiles = document.getElementById('selectedFiles');

  const scenarioNameInput = document.getElementById('scenarioName');
  const saveScenarioBtn = document.getElementById('saveScenarioBtn');
  const loadScenarioSelect = document.getElementById('loadScenarioSelect');
  const deleteScenarioBtn = document.getElementById('deleteScenarioBtn');

  const newSpecInput = document.getElementById('newSpecInput');
  const addSpecBtn = document.getElementById('addSpecBtn');

  const capProfessor = document.getElementById('capProfessor');
  const capAssociate = document.getElementById('capAssociate');
  const capAssistant = document.getElementById('capAssistant');
  const capLecturer = document.getElementById('capLecturer');

  const notesInput = document.getElementById('notesInput');

  const facultyTbody = document.querySelector('#facultyTable tbody');
  const coreCoursesTbody = document.querySelector('#coreCoursesTable tbody');
  const electiveCoursesTbody = document.querySelector('#electiveCoursesTable tbody');

  const DESIGNATIONS = ['Professor', 'Associate Professor', 'Assistant Professor', 'Lecturer'];
  const SPECIALIZATIONS = ['AI', 'ML', 'Data Science', 'Networks', 'Security', 'Systems', 'Databases', 'Software Engineering', 'HCI', 'Theory'];
  const HOURS = [1,2,3,4,5,6];

  const downloadExcelBtn = document.getElementById('downloadExcelBtn');
  const editResultsBtn = document.getElementById('editResultsBtn');
  const saveResultsBtn = document.getElementById('saveResultsBtn');
  const resultToolbar = document.getElementById('resultToolbar');

  let latestAssignments = [];
  let isEditingResults = false;

  function onError(message) {
    resultEl.style.display = 'block';
    resultEl.innerHTML = `<div class="error">${escapeHtml(message)}</div>`;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function updateFileList() {
    const files = Array.from(dataFileInput.files);
    if (files.length === 0) {
      fileList.style.display = 'none';
      return;
    }
    
    fileList.style.display = 'block';
    selectedFiles.innerHTML = '';
    files.forEach((file, index) => {
      const li = document.createElement('li');
      li.textContent = `${index + 1}. ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
      selectedFiles.appendChild(li);
    });
  }

  (async function initPrefs() {
    try {
      const stored = await chrome.storage?.sync?.get?.(['theme', 'geminiApiKey']);
      const theme = stored?.theme || 'dark';
      document.documentElement.setAttribute('data-theme', theme);
      if (themeSelect) themeSelect.value = theme;
      if (apiKeyInput && stored?.geminiApiKey) apiKeyInput.value = stored.geminiApiKey;
      await refreshScenarioList();
    } catch (_) {}
  })();

  async function refreshScenarioList(selectName) {
    try {
      const { scenariosIndex = [] } = await chrome.storage?.local?.get?.(['scenariosIndex']) || {};
      loadScenarioSelect.innerHTML = '<option value="">Load scenario…</option>';
      scenariosIndex.forEach(name => {
        const opt = document.createElement('option');
        opt.value = name; opt.textContent = name; loadScenarioSelect.appendChild(opt);
      });
      if (selectName) loadScenarioSelect.value = selectName;
    } catch (_) {}
  }

  saveApiKeyBtn?.addEventListener('click', async () => {
    const key = (apiKeyInput?.value || '').trim();
    try {
      await chrome.storage?.sync?.set?.({ geminiApiKey: key });
      saveApiKeyBtn.textContent = 'Saved';
      setTimeout(() => (saveApiKeyBtn.textContent = 'Save key'), 1200);
    } catch (_) {}
  });

  themeSelect?.addEventListener('change', async (e) => {
    const theme = e.target.value === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    try { await chrome.storage?.sync?.set?.({ theme }); } catch (_) {}
  });

  function createSelect(options, multiple) {
    const sel = document.createElement('select');
    if (multiple) sel.multiple = true;
    options.forEach(o => {
      const opt = document.createElement('option');
      opt.value = o;
      opt.textContent = o;
      sel.appendChild(opt);
    });
    return sel;
  }

  function getCourseNames() {
    const core = Array.from(coreCoursesTbody.querySelectorAll('tr')).map(r => r.querySelector('input[name="course-name"]')?.value?.trim()).filter(Boolean);
    const elective = Array.from(electiveCoursesTbody.querySelectorAll('tr')).map(r => r.querySelector('input[name="course-name"]')?.value?.trim()).filter(Boolean);
    return [...core, ...elective];
  }

  function createPrevCoursesSelect() {
    const courseNames = getCourseNames();
    return createSelect(courseNames, true);
  }

  function syncAllPrevCourseSelects() {
    const names = getCourseNames();
    const selects = facultyTbody.querySelectorAll('select[data-type="prev-courses"]');
    selects.forEach(sel => {
      const selectedValues = Array.from(sel.selectedOptions).map(o => o.value);
      sel.innerHTML = '';
      names.forEach(name => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        sel.appendChild(opt);
      });
      Array.from(sel.options).forEach(o => {
        if (selectedValues.includes(o.value)) o.selected = true;
      });
    });
  }

  function addFacultyRow(preset) {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.placeholder = 'Full name';
    if (preset && preset.name) nameInput.value = preset.name;
    tdName.appendChild(nameInput);

    const tdDesig = document.createElement('td');
    const desigSel = createSelect(DESIGNATIONS, false);
    if (preset && preset.designation) desigSel.value = preset.designation;
    tdDesig.appendChild(desigSel);

    const tdSpec = document.createElement('td');
    const specSel = createSelect(SPECIALIZATIONS, true);
    if (Array.isArray(preset?.specializations)) {
      // defer selection until appended
      setTimeout(() => {
        preset.specializations.forEach(s => {
          let opt = Array.from(specSel.options).find(o => o.value === s);
          if (!opt) { const newOpt = document.createElement('option'); newOpt.value = s; newOpt.textContent = s; specSel.appendChild(newOpt); }
          Array.from(specSel.options).forEach(o => { if (o.value === s) o.selected = true; });
        });
      }, 0);
    }
    tdSpec.appendChild(specSel);

    const tdSpecOther = document.createElement('td');
    const specOther = document.createElement('input');
    specOther.type = 'text';
    specOther.placeholder = 'Comma-separated';
    tdSpecOther.appendChild(specOther);

    const tdPrev = document.createElement('td');
    const prevSel = createPrevCoursesSelect();
    prevSel.setAttribute('data-type', 'prev-courses');
    tdPrev.appendChild(prevSel);

    const tdActions = document.createElement('td');
    const delBtn = document.createElement('button');
    delBtn.className = 'btn danger';
    delBtn.textContent = 'Remove';
    delBtn.addEventListener('click', () => tr.remove());
    tdActions.appendChild(delBtn);

    tr.appendChild(tdName);
    tr.appendChild(tdDesig);
    tr.appendChild(tdSpec);
    tr.appendChild(tdSpecOther);
    tr.appendChild(tdPrev);
    tr.appendChild(tdActions);

    facultyTbody.appendChild(tr);

    if (Array.isArray(preset?.previousCourses) && preset.previousCourses.length) {
      const pSel = tr.querySelector('select[data-type="prev-courses"]');
      preset.previousCourses.forEach(pc => {
        const o = Array.from(pSel.options).find(o => o.value === pc);
        if (o) o.selected = true;
      });
    }
  }

  function addCourseRow(targetTbody, preset) {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    const courseInput = document.createElement('input');
    courseInput.type = 'text';
    courseInput.name = 'course-name';
    courseInput.placeholder = 'Course name';
    if (preset && preset.course) courseInput.value = preset.course;
    courseInput.addEventListener('input', syncAllPrevCourseSelects);
    tdName.appendChild(courseInput);

    const tdHours = document.createElement('td');
    const hoursSel = createSelect(HOURS.map(String), false);
    if (preset && preset.hours) hoursSel.value = String(preset.hours);
    tdHours.appendChild(hoursSel);

    const tdSections = document.createElement('td');
    const sectionsInput = document.createElement('input');
    sectionsInput.type = 'number';
    sectionsInput.min = '1';
    sectionsInput.placeholder = '1';
    if (preset && preset.sections) sectionsInput.value = String(preset.sections);
    tdSections.appendChild(sectionsInput);

    const tdActions = document.createElement('td');
    const delBtn = document.createElement('button');
    delBtn.className = 'btn danger';
    delBtn.textContent = 'Remove';
    delBtn.addEventListener('click', () => { tr.remove(); syncAllPrevCourseSelects(); });
    tdActions.appendChild(delBtn);

    tr.appendChild(tdName);
    tr.appendChild(tdHours);
    tr.appendChild(tdSections);
    tr.appendChild(tdActions);

    targetTbody.appendChild(tr);
    syncAllPrevCourseSelects();
  }

  function collectFaculty() {
    const rows = Array.from(facultyTbody.querySelectorAll('tr'));
    return rows.map(r => {
      const inputs = r.querySelectorAll('input, select');
      const name = inputs[0].value.trim();
      const designation = inputs[1].value;
      const specSel = inputs[2];
      const selectedSpecs = Array.from(specSel.selectedOptions).map(o => o.value);
      const otherSpecs = inputs[3].value.split(',').map(s => s.trim()).filter(Boolean);
      const prevSel = inputs[4];
      const prevCourses = Array.from(prevSel.selectedOptions).map(o => o.value);
      return {
        name,
        designation,
        specializations: [...selectedSpecs, ...otherSpecs],
        previousCourses: prevCourses
      };
    }).filter(f => f.name);
  }

  function collectCourses() {
    function rowsToCourses(tbody, category) {
      const rows = Array.from(tbody.querySelectorAll('tr'));
      return rows.map(r => {
        const nameInput = r.querySelector('input[name="course-name"]');
        const selects = r.querySelectorAll('select');
        const hoursSel = selects[0];
        const sectionsInput = r.querySelector('input[type="number"]');
        const course = nameInput?.value?.trim() || '';
        const hours = Number(hoursSel?.value || '0');
        const sections = Math.max(1, Number(sectionsInput?.value || '1'));
        return { course, category, hours, sections };
      }).filter(c => c.course && c.hours > 0 && c.sections > 0);
    }
    return [
      ...rowsToCourses(coreCoursesTbody, 'Core'),
      ...rowsToCourses(electiveCoursesTbody, 'Elective')
    ];
  }

  function collectCapacities() {
    return {
      Professor: Number(capProfessor.value || '0'),
      'Associate Professor': Number(capAssociate.value || '0'),
      'Assistant Professor': Number(capAssistant.value || '0'),
      Lecturer: Number(capLecturer.value || '0')
    };
  }

  function collectAllState() {
    return {
      theme: document.documentElement.getAttribute('data-theme') || 'dark',
      apiKey: (apiKeyInput?.value || '').trim(),
      courses: collectCourses(),
      faculty: collectFaculty(),
      capacities: collectCapacities(),
      notes: (notesInput?.value || '').trim()
    };
  }

  async function saveScenario() {
    const name = (scenarioNameInput?.value || '').trim();
    if (!name) return onError('Please enter a scenario name.');
    const snapshot = collectAllState();
    try {
      const key = `scenario:${name}`;
      await chrome.storage?.local?.set?.({ [key]: snapshot });
      const { scenariosIndex = [] } = await chrome.storage?.local?.get?.(['scenariosIndex']) || {};
      if (!scenariosIndex.includes(name)) {
        scenariosIndex.push(name);
        await chrome.storage?.local?.set?.({ scenariosIndex });
      }
      await refreshScenarioList(name);
      resultEl.style.display = 'block';
      resultEl.innerHTML = '<div class="hint">Scenario saved.</div>';
    } catch (e) { onError(e.message || String(e)); }
  }

  async function loadScenario(name) {
    try {
      const key = `scenario:${name}`;
      const obj = await chrome.storage?.local?.get?.([key]);
      const data = obj?.[key];
      if (!data) return onError('Scenario not found.');

      document.documentElement.setAttribute('data-theme', data.theme || 'dark');
      if (themeSelect) themeSelect.value = data.theme || 'dark';
      if (apiKeyInput && data.apiKey) {
        apiKeyInput.value = data.apiKey;
        try { await chrome.storage?.sync?.set?.({ geminiApiKey: data.apiKey }); } catch (_) {}
      }

      // Reset tables
      coreCoursesTbody.innerHTML = '';
      electiveCoursesTbody.innerHTML = '';
      facultyTbody.innerHTML = '';

      // Courses
      (data.courses || []).forEach(c => {
        const target = c.category === 'Elective' ? electiveCoursesTbody : coreCoursesTbody;
        addCourseRow(target, { course: c.course, hours: c.hours, sections: c.sections });
      });

      // Capacities
      const cap = data.capacities || {};
      if (typeof cap.Professor === 'number') capProfessor.value = cap.Professor;
      if (typeof cap['Associate Professor'] === 'number') capAssociate.value = cap['Associate Professor'];
      if (typeof cap['Assistant Professor'] === 'number') capAssistant.value = cap['Assistant Professor'];
      if (typeof cap.Lecturer === 'number') capLecturer.value = cap.Lecturer;

      // Faculty
      (data.faculty || []).forEach(f => addFacultyRow(f));

      notesInput.value = data.notes || '';
      syncAllPrevCourseSelects();

      resultEl.style.display = 'block';
      resultEl.innerHTML = '<div class="hint">Scenario loaded.</div>';
    } catch (e) { onError(e.message || String(e)); }
  }

  async function deleteScenario() {
    const name = loadScenarioSelect.value;
    if (!name) return onError('Choose a scenario to delete.');
    try {
      const key = `scenario:${name}`;
      await chrome.storage?.local?.remove?.([key]);
      const { scenariosIndex = [] } = await chrome.storage?.local?.get?.(['scenariosIndex']) || {};
      const next = scenariosIndex.filter(n => n !== name);
      await chrome.storage?.local?.set?.({ scenariosIndex: next });
      await refreshScenarioList('');
      resultEl.style.display = 'block';
      resultEl.innerHTML = '<div class="hint">Scenario deleted.</div>';
    } catch (e) { onError(e.message || String(e)); }
  }

  saveScenarioBtn?.addEventListener('click', saveScenario);
  loadScenarioSelect?.addEventListener('change', (e) => {
    const name = e.target.value; if (name) loadScenario(name);
  });
  deleteScenarioBtn?.addEventListener('click', deleteScenario);

  // Upload & Extract
  extractBtn?.addEventListener('click', async () => {
    try {
      const files = Array.from(dataFileInput?.files || []);
      if (files.length === 0) return onError('Please choose at least one file first.');
      
      resultEl.style.display = 'block';
      resultEl.innerHTML = `<div class="hint">Extracting from ${files.length} file(s) with Gemini…</div>`;
      const { geminiApiKey } = await chrome.storage?.sync?.get?.(['geminiApiKey']) || {};
      const apiKey = geminiApiKey || (apiKeyInput?.value || '').trim();

      // Process all files and combine results
      let allCourses = [];
      let allFaculty = [];
      let allCapacities = {};
      let allNotes = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const lower = (file.name || '').toLowerCase();
        
        let response;
        if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
          const text = await file.text();
          response = await chrome.runtime.sendMessage({ type: 'EXTRACT_FROM_TEXT', text, apiKey });
        } else {
          // Fallback: send file to Gemini (xlsx/xls and others)
          const buf = await file.arrayBuffer();
          const base64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
          response = await chrome.runtime.sendMessage({ type: 'EXTRACT_FROM_FILE', fileName: file.name, fileBase64: base64, mimeType: file.type || 'application/octet-stream', apiKey });
        }
        
        if (!response || !response.ok) {
          console.warn(`Failed to extract from ${file.name}:`, response?.error);
          continue; // Skip this file and continue with others
        }
        
        const { courses = [], faculty = [], capacities = {}, notes = '' } = response;
        allCourses = allCourses.concat(courses);
        allFaculty = allFaculty.concat(faculty);
        
        // Merge capacities (take the highest values)
        Object.keys(capacities).forEach(designation => {
          if (typeof capacities[designation] === 'number' && capacities[designation] > 0) {
            allCapacities[designation] = Math.max(allCapacities[designation] || 0, capacities[designation]);
          }
        });
        
        if (notes) allNotes.push(`From ${file.name}: ${notes}`);
      }
      
      if (allCourses.length === 0 && allFaculty.length === 0) {
        return onError('No valid data found in any of the uploaded files.');
      }
      
      // Only clear courses tables, preserve existing faculty
      coreCoursesTbody.innerHTML = '';
      electiveCoursesTbody.innerHTML = '';
      
      // Add all courses
      allCourses.forEach(c => {
        const target = c.category === 'Elective' ? electiveCoursesTbody : coreCoursesTbody;
        addCourseRow(target, { course: c.course, hours: c.hours, sections: c.sections });
      });
      
      // Update capacities with merged values
      Object.keys(allCapacities).forEach(designation => {
        if (designation === 'Professor') capProfessor.value = allCapacities[designation];
        else if (designation === 'Associate Professor') capAssociate.value = allCapacities[designation];
        else if (designation === 'Assistant Professor') capAssistant.value = allCapacities[designation];
        else if (designation === 'Lecturer') capLecturer.value = allCapacities[designation];
      });
      
      // Add all faculty (don't clear existing ones)
      allFaculty.forEach(f => addFacultyRow(f));
      
      // Append all notes
      if (allNotes.length > 0) {
        const existingNotes = notesInput.value.trim();
        const combinedNotes = allNotes.join('\n\n');
        notesInput.value = existingNotes ? `${existingNotes}\n\n${combinedNotes}` : combinedNotes;
      }
      
      resultEl.innerHTML = `<div class="hint">Extraction complete from ${files.length} file(s). Added ${allCourses.length} courses and ${allFaculty.length} faculty. Review and adjust if needed.</div>`;
    } catch (err) { onError(err && err.message ? err.message : String(err)); }
  });

  addFacultyBtn.addEventListener('click', () => addFacultyRow());
  addCoreCourseBtn.addEventListener('click', () => addCourseRow(coreCoursesTbody));
  addElectiveCourseBtn.addEventListener('click', () => addCourseRow(electiveCoursesTbody));

  // Add specialization functionality
  addSpecBtn?.addEventListener('click', () => {
    const newSpec = (newSpecInput?.value || '').trim();
    if (!newSpec) return;
    SPECIALIZATIONS.push(newSpec);
    newSpecInput.value = '';
    
    // Update all specialization dropdowns
    const specSelects = document.querySelectorAll('select[multiple]');
    specSelects.forEach(sel => {
      if (Array.from(sel.options).some(opt => opt.value === newSpec)) return; // already exists
      const opt = document.createElement('option');
      opt.value = newSpec;
      opt.textContent = newSpec;
      sel.appendChild(opt);
    });
  });

  // File selection handler
  dataFileInput?.addEventListener('change', updateFileList);

  // Seed one row for convenience
  addCourseRow(coreCoursesTbody, {});
  addCourseRow(electiveCoursesTbody, {});
  addFacultyRow({});

  generateBtn.addEventListener('click', async () => {
    try {
      generateBtn.disabled = true;
      resultEl.style.display = 'block';
      resultEl.innerHTML = '<div class="hint">Thinking with Gemini Flash 2.0…</div>';
      const faculty = collectFaculty();
      const courses = collectCourses();
      const capacities = collectCapacities();
      const notes = (notesInput?.value || '').trim();
      const { geminiApiKey } = await chrome.storage?.sync?.get?.(['geminiApiKey']) || {};
      const apiKey = geminiApiKey || (apiKeyInput?.value || '').trim();
      const response = await chrome.runtime.sendMessage({ type: 'GENERATE_WORKLOAD', faculty, courses, capacities, notes, apiKey });
      if (response && response.ok && Array.isArray(response.assignments)) {
        renderTable(response.assignments);
      } else if (response && response.error) {
        onError(response.error);
      } else {
        onError('Unexpected response.');
      }
    } catch (err) {
      onError(err && err.message ? err.message : String(err));
    } finally {
      generateBtn.disabled = false;
    }
  });

  function renderTable(assignments) {
    latestAssignments = Array.isArray(assignments) ? JSON.parse(JSON.stringify(assignments)) : [];
    if (!Array.isArray(assignments) || assignments.length === 0) {
      resultEl.style.display = 'block';
      resultEl.innerHTML = '<div class="hint">No assignments returned. Try adjusting your inputs.</div>';
      resultToolbar.style.display = 'none';
      return;
    }

    // Group assignments by designation
    const grouped = {};
    latestAssignments.forEach(assignment => {
      const designation = assignment.designation || 'Unknown';
      if (!grouped[designation]) {
        grouped[designation] = [];
      }
      grouped[designation].push(assignment);
    });

    // Create tables for each designation
    const container = document.createElement('div');
    container.className = 'results-container';

    Object.keys(grouped).sort().forEach(designation => {
      const designationDiv = document.createElement('div');
      designationDiv.className = 'designation-group';
      
      const header = document.createElement('h3');
      header.textContent = `${designation}s (${grouped[designation].length} faculty)`;
      header.className = 'designation-header';
      designationDiv.appendChild(header);

      const table = document.createElement('table');
      table.className = 'results-table';
      table.innerHTML = `
        <thead>
          <tr>
            <th>Name</th>
            <th>Assigned courses</th>
            <th>Total weekly hours</th>
            <th>Remaining capacity</th>
          </tr>
        </thead>
      `;
      
      const tbody = document.createElement('tbody');
      grouped[designation].forEach((r, rowIdx) => {
        // Format courses vertically (one per line)
        const assignedStr = (r.assignedCourses || []).map(c => `${c.course} (${Number(c.hours)}h)`).join('\n');
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td contenteditable="false" data-field="name">${escapeHtml(r.name || '')}</td>
          <td contenteditable="false" data-field="assigned" style="white-space: pre-line;">${escapeHtml(assignedStr)}</td>
          <td contenteditable="false" data-field="totalHours">${Number(r.totalHours || 0)}</td>
          <td contenteditable="false" data-field="remainingCapacity">${Number(r.remainingCapacity || 0)}</td>
        `;
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      designationDiv.appendChild(table);
      container.appendChild(designationDiv);
    });

    resultEl.style.display = 'block';
    resultEl.innerHTML = '';
    resultEl.appendChild(container);
    resultToolbar.style.display = 'flex';
    setEditing(false);
  }

  function setEditing(editing) {
    isEditingResults = editing;
    const cells = resultEl.querySelectorAll('[contenteditable]');
    cells.forEach(c => c.setAttribute('contenteditable', editing ? 'true' : 'false'));
    editResultsBtn.style.display = editing ? 'none' : 'inline-block';
    saveResultsBtn.style.display = editing ? 'inline-block' : 'none';
  }

  editResultsBtn?.addEventListener('click', () => setEditing(true));

  saveResultsBtn?.addEventListener('click', () => {
    // Parse edited table back into latestAssignments
    const rows = Array.from(resultEl.querySelectorAll('tbody tr'));
    rows.forEach((tr, idx) => {
      const cells = tr.querySelectorAll('td');
      const name = cells[0].textContent.trim();
      const designation = cells[1].textContent.trim();
      const assigned = cells[2].textContent.trim();
      const totalHours = Number(cells[3].textContent.trim() || '0');
      const remainingCapacity = Number(cells[4].textContent.trim() || '0');
      const assignedCourses = parseAssignedCourses(assigned);
      latestAssignments[idx] = { name, designation, assignedCourses, totalHours, remainingCapacity };
    });
    setEditing(false);
    resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  function parseAssignedCourses(text) {
    // Expect a comma-separated list like: "Course A (3h), Course B (2h)"
    if (!text) return [];
    return text.split(',').map(s => s.trim()).filter(Boolean).map(entry => {
      const m = entry.match(/^(.*)\((\d+)h\)$/);
      if (m) {
        return { course: m[1].trim(), hours: Number(m[2]) };
      }
      // Fallback: if no hours pattern, keep course name, hours unknown -> 0
      return { course: entry, hours: 0 };
    });
  }

  downloadExcelBtn?.addEventListener('click', () => {
    if (!latestAssignments.length) return onError('Nothing to download yet.');
    const rows = [['Name','Designation','Assigned courses','Total weekly hours','Remaining capacity']];
    latestAssignments.forEach(r => {
      const assigned = (r.assignedCourses || []).map(c => `${c.course} (${Number(c.hours)}h)`).join('; ');
      rows.push([r.name || '', r.designation || '', assigned, String(Number(r.totalHours || 0)), String(Number(r.remainingCapacity || 0))]);
    });
    const csv = rows.map(r => r.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'workload_distribution.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  function escapeCsv(v) {
    const s = String(v ?? '');
    if (s.includes('"') || s.includes(',') || s.includes('\n')) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }
})();
