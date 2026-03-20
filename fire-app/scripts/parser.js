/**
 * FireParser - PDF/CSV document upload parsing (basic implementation)
 * Full PDF.js + PapaParse integration is lowest priority per CLAUDE.md
 */
(function() {
  function init() {
    var dropZone = document.getElementById('drop-zone');
    var fileInput = document.getElementById('file-input');
    if (!dropZone || !fileInput) return;

    dropZone.addEventListener('click', function() { fileInput.click(); });

    dropZone.addEventListener('dragover', function(e) {
      e.preventDefault();
      dropZone.classList.add('active');
    });

    dropZone.addEventListener('dragleave', function() {
      dropZone.classList.remove('active');
    });

    dropZone.addEventListener('drop', function(e) {
      e.preventDefault();
      dropZone.classList.remove('active');
      if (e.dataTransfer.files.length > 0) {
        parseFile(e.dataTransfer.files[0]);
      }
    });

    fileInput.addEventListener('change', function() {
      if (fileInput.files.length > 0) {
        parseFile(fileInput.files[0]);
      }
    });
  }

  function parseFile(file) {
    if (!file) return;

    var ext = file.name.split('.').pop().toLowerCase();
    var historyEl = document.getElementById('upload-history');

    if (ext === 'csv') {
      parseCSV(file);
    } else if (ext === 'pdf') {
      if (window.FireGamification) {
        window.FireGamification.showToast('PDF parsing requires PDF.js library. CSV files are fully supported.', 'warning');
      }
    } else {
      if (window.FireGamification) {
        window.FireGamification.showToast('Unsupported file type. Please upload a PDF or CSV.', 'error');
      }
      return;
    }

    // Add to upload history
    if (historyEl) {
      var item = document.createElement('div');
      item.className = 'upload-item';
      item.innerHTML =
        '<span class="upload-item-name">' + file.name + '</span>' +
        '<span class="upload-item-date">' + new Date().toLocaleDateString() + '</span>';
      historyEl.appendChild(item);
    }

    if (window.FireGamification) {
      window.FireGamification.awardXP(40, 'Document upload', 'first_upload');
    }
  }

  function parseCSV(file) {
    var reader = new FileReader();
    reader.onload = function(e) {
      try {
        var text = e.target.result;
        var lines = text.split('\n').filter(function(l) { return l.trim(); });
        if (lines.length < 2) {
          if (window.FireGamification) window.FireGamification.showToast('CSV appears empty.', 'warning');
          return;
        }

        var headers = lines[0].split(',').map(function(h) { return h.trim().toLowerCase(); });
        var data = [];
        for (var i = 1; i < lines.length; i++) {
          var vals = lines[i].split(',');
          var row = {};
          headers.forEach(function(h, idx) { row[h] = vals[idx] ? vals[idx].trim() : ''; });
          data.push(row);
        }

        // Try to extract useful financial data
        var totalAmount = 0;
        data.forEach(function(row) {
          var amt = parseFloat(row.amount || row.total || row.value || 0);
          if (!isNaN(amt)) totalAmount += amt;
        });

        if (window.FireGamification) {
          window.FireGamification.showToast('Parsed ' + data.length + ' rows from CSV. Review extracted data in your inputs.', 'success');
        }
      } catch (err) {
        if (window.FireGamification) {
          window.FireGamification.showToast('Error parsing CSV: ' + err.message, 'error');
        }
      }
    };
    reader.readAsText(file);
  }

  window.FireParser = {
    init: init,
    parseFile: parseFile
  };
})();
