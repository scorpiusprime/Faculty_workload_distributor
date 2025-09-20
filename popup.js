(function() {
  const facultyInput = document.getElementById('facultyInput');
  const coursesInput = document.getElementById('coursesInput');
  const generateBtn = document.getElementById('generateBtn');
  const resultEl = document.getElementById('result');

  function parseFaculty(text) {
    // Line format: Name | Designation | Specializations (comma) | Previous Courses (comma)
    return text
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .map(line => {
        const parts = line.split('|').map(p => p.trim());
        const [name = '', designation = '', specializations = '', previous = ''] = parts;
        return {
          name,
          designation,
          specializations: specializations ? specializations.split(',').map(s => s.trim()).filter(Boolean) : [],
          previousCourses: previous ? previous.split(',').map(s => s.trim()).filter(Boolean) : []
        };
      });
  }

  function parseCourses(text) {
    // Line format: Course Name | Weekly Hours
    return text
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .map(line => {
        const parts = line.split('|').map(p => p.trim());
        const [course = '', hoursStr = '0'] = parts;
        const hours = Number(hoursStr.replace(/[^0-9.]/g, '')) || 0;
        return { course, hours };
      });
  }

  function renderTable(assignments) {
    // Expected format from background: array of rows
    // [{ name, designation, assignedCourses: [ { course, hours } ], totalHours, remainingCapacity }]
    const rows = Array.isArray(assignments) ? assignments : [];
    if (rows.length === 0) {
      resultEl.style.display = 'block';
      resultEl.innerHTML = '<div class="muted">No assignments returned. Please adjust inputs and try again.</div>';
      return;
    }

    const table = document.createElement('table');
    table.innerHTML = `
      <thead>
        <tr>
          <th>Name</th>
          <th>Designation</th>
          <th>Assigned courses</th>
          <th>Total weekly hours</th>
          <th>Remaining capacity</th>
        </tr>
      </thead>
    `;

    const tbody = document.createElement('tbody');
    rows.forEach(r => {
      const assigned = (r.assignedCourses || []).map(c => `${c.course} (${c.hours}h)`).join(', ');
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${escapeHtml(r.name || '')}</td>
        <td>${escapeHtml(r.designation || '')}</td>
        <td>${escapeHtml(assigned)}</td>
        <td>${Number(r.totalHours || 0)}</td>
        <td>${Number(r.remainingCapacity || 0)}</td>
      `;
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    resultEl.style.display = 'block';
    resultEl.innerHTML = '';
    resultEl.appendChild(table);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function onError(message) {
    resultEl.style.display = 'block';
    resultEl.innerHTML = `<div class="muted">${escapeHtml(message || 'Something went wrong. Please try again.')}</div>`;
  }

  generateBtn.addEventListener('click', async () => {
    try {
      generateBtn.disabled = true;
      resultEl.style.display = 'block';
      resultEl.innerHTML = '<div class="muted">Thinking with Gemini Flash 2.0…</div>';

      const faculty = parseFaculty(facultyInput.value || '');
      const courses = parseCourses(coursesInput.value || '');

      const payload = { type: 'GENERATE_WORKLOAD', faculty, courses };
      const response = await chrome.runtime.sendMessage(payload);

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
})();
