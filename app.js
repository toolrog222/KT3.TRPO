'use strict';

/* =========================================================
   Константы
   ========================================================= */

const SAMPLE_ENV = [
  '# Основные настройки сервера',
  'NODE_ENV=production',
  'PORT=3000',
  'appName=MyService',
  'BACKUP_PORT=70000',
  '',
  '# Сеть и контакты',
  'API_URL=https://api.myapp.ru',
  'WRONG_URL=ftp://files.local',
  'ADMIN_EMAIL=dev@company.ru',
  'SUPPORT_EMAIL=broken-mail@site',
  '',
  '# Секреты и ключи',
  'JWT_SECRET=Str0ng!Pass99',
  'DB_PASSWORD=qwerty',
  'STRIPE_API_KEY="Sk_Live_987654321"',
  'NODE_ENV=staging',
  'BROKEN LINE WITHOUT EQUALS'
].join('\n');

/* Регулярные выражения для валидации */

const KEY_RE = /^[A-Z][A-Z0-9_]*$/;                                   // UPPER_SNAKE_CASE
const PORT_RE = /PORT$/;
const URL_KEY_RE = /URL$/;
const EMAIL_KEY_RE = /EMAIL/;
const SECRET_KEY_RE = /(SECRET|PASSWORD|TOKEN|KEY)$/;

// URL: http(s)://домен.зона (или localhost) с необязательным портом и путём
const URL_VALUE_RE = /^https?:\/\/(?:localhost|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,})(?::\d{1,5})?(?:[\/?#][^\s]*)?$/i;

// Email: имя@домен.зона (зона >= 2 лат. букв), без пробелов
const EMAIL_VALUE_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

// Секрет: >=10 символов, есть a-z, A-Z, 0-9, без пробелов (lookahead)
const SECRET_VALUE_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?!.*\s).{10,}$/;

/* Разбор строки КЛЮЧ=ЗНАЧЕНИЕ с именованными группами */
const LINE_RE = /^(?<key>[^=\s#][^=]*?)\s*=\s*(?<value>.*)$/;

/* =========================================================
   DOM-элементы
   ========================================================= */

const $ = (id) => document.getElementById(id);

const envInput      = $('envInput');
const btnSample     = $('btnSample');
const btnValidate   = $('btnValidate');
const btnGenerate   = $('btnGenerate');
const resultBody    = $('resultBody');
const exampleOutput = $('exampleOutput');
const btnCopy       = $('btnCopy');
const btnDownload   = $('btnDownload');
const copyStatus    = $('copyStatus');

const statTotal   = $('statTotal');
const statValid   = $('statValid');
const statInvalid = $('statInvalid');
const statSyntax  = $('statSyntax');

let lastRows = []; // результат последней проверки
let generatedExample = '';

/* =========================================================
   Утилиты
   ========================================================= */

function stripQuotes(value) {
  return value.replace(/^["']|["']$/g, '');
}

function safeSetText(el, text) {
  el.textContent = text;
}

/* =========================================================
   Шаг 1+2: Разбор и валидация .env
   ========================================================= */

function analyzeEnv(text) {
  const lines = text.split(/\r?\n/);
  const seenKeys = new Set();
  const rows = [];

  lines.forEach((rawLine, idx) => {
    const lineNo = idx + 1;
    const trimmed = rawLine.trim();

    // Пустые строки и комментарии — пропускаем
    if (trimmed === '' || /^\s*#/.test(rawLine)) return;

    // Строка не соответствует КЛЮЧ=ЗНАЧЕНИЕ
    const m = trimmed.match(LINE_RE);
    if (!m) {
      rows.push({
        line: lineNo,
        key: '—',
        value: trimmed,
        status: 'syntax',
        errors: ['Синтаксическая ошибка: строка не соответствует формату КЛЮЧ=ЗНАЧЕНИЕ']
      });
      return;
    }

    const key = m.groups.key.trim();
    const rawValue = m.groups.value.trim();
    const value = stripQuotes(rawValue);
    const errors = [];

    // Дубликат ключа
    const isDuplicate = seenKeys.has(key);
    if (isDuplicate) errors.push('Дубликат ключа');

    // 1. Формат имени ключа
    if (!KEY_RE.test(key)) {
      errors.push('Неверный формат ключа (ожидается UPPER_SNAKE_CASE)');
    }

    // 2. Обязательность значения
    if (value === '') {
      errors.push('Пустое значение');
    } else {
      // 3. Порты
      if (PORT_RE.test(key)) {
        const portNum = /^\d+$/.test(value) ? Number(value) : NaN;
        if (!/^\d+$/.test(value) || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
          errors.push('Порт должен быть числом от 1 до 65535');
        }
      }

      // 4. URL
      if (URL_KEY_RE.test(key) && !URL_VALUE_RE.test(value)) {
        errors.push('Неверный URL (нужен http(s)://домен.зона или localhost)');
      }

      // 5. Email
      if (EMAIL_KEY_RE.test(key) && !EMAIL_VALUE_RE.test(value)) {
        errors.push('Неверный формат email');
      }

      // 6. Секреты
      if (SECRET_KEY_RE.test(key) && !SECRET_VALUE_RE.test(value)) {
        errors.push('Слабый секрет (нужно ≥10 символов, a-z, A-Z, 0-9, без пробелов)');
      }
    }

    if (!isDuplicate) seenKeys.add(key);

    rows.push({
      line: lineNo,
      key,
      value,
      status: errors.length ? 'error' : 'ok',
      errors
    });
  });

  return rows;
}

/* =========================================================
   Шаг 3: Отрисовка результатов
   ========================================================= */

function renderStats(rows) {
  const total = rows.length;
  const syntax = rows.filter(r => r.status === 'syntax').length;
  const invalid = rows.filter(r => r.status === 'error').length;
  const valid = rows.filter(r => r.status === 'ok').length;

  safeSetText(statTotal, String(total));
  safeSetText(statValid, String(valid));
  safeSetText(statInvalid, String(invalid));
  safeSetText(statSyntax, String(syntax));
}

function getActiveFilter() {
  const checked = document.querySelector('input[name="filter"]:checked');
  return checked ? checked.value : 'all';
}

function renderTable() {
  const filter = getActiveFilter();
  resultBody.textContent = '';

  const rowsToShow = lastRows.filter(r => {
    if (filter === 'errors') return r.status !== 'ok';
    return true;
  });

  rowsToShow.forEach(r => {
    const tr = document.createElement('tr');
    tr.className = r.status === 'ok' ? 'row-ok'
                  : r.status === 'syntax' ? 'row-syn'
                  : 'row-err';

    const tdLine = document.createElement('td');
    safeSetText(tdLine, String(r.line));

    const tdKey = document.createElement('td');
    safeSetText(tdKey, r.key);

    const tdVal = document.createElement('td');
    tdVal.className = 'cell-value';
    safeSetText(tdVal, r.value);

    const tdStatus = document.createElement('td');
    if (r.status === 'ok') {
      safeSetText(tdStatus, 'OK');
    } else {
      safeSetText(tdStatus, r.errors.join('; '));
    }

    tr.append(tdLine, tdKey, tdVal, tdStatus);
    resultBody.appendChild(tr);
  });
}

function runValidation() {
  lastRows = analyzeEnv(envInput.value);
  renderStats(lastRows);
  renderTable();
}

/* =========================================================
   Шаг 4: Генерация .env.example
   ========================================================= */

function generateExample(text) {
  let result = text;

  // 1) Секреты: KEY=... или KEY="..." -> KEY=CHANGE_ME
  //    Группа 1 — имя ключа с =, значение (с кавычками) заменяем целиком.
  result = result.replace(
    /^([A-Z][A-Z0-9_]*(?:SECRET|PASSWORD|TOKEN|KEY))\s*=.*$/gm,
    '$1=CHANGE_ME'
  );

  // 2) Email: KEY=... -> KEY=***@домен.зона (маскируем имя)
  //    Если email валиден — маскируем локальную часть, иначе — admin@example.com
  result = result.replace(
    /^([A-Z][A-Z0-9_]*EMAIL)\s*=\s*(.*)$/gm,
    (full, key, rawValue) => {
      const value = stripQuotes(rawValue.trim());
      if (EMAIL_VALUE_RE.test(value)) {
        const at = value.indexOf('@');
        return `${key}=***${value.slice(at)}`;
      }
      return `${key}=admin@example.com`;
    }
  );

  return result;
}

function runGenerate() {
  generatedExample = generateExample(envInput.value);
  safeSetText(exampleOutput, generatedExample);
  safeSetText(copyStatus, '');
}

/* =========================================================
   Копирование и скачивание
   ========================================================= */

async function copyExample() {
  if (!generatedExample) {
    safeSetText(copyStatus, 'Сначала сформируйте .env.example');
    return;
  }
  try {
    await navigator.clipboard.writeText(generatedExample);
    safeSetText(copyStatus, 'Скопировано в буфер обмена ✓');
  } catch (err) {
    safeSetText(copyStatus, 'Не удалось скопировать: ' + err.message);
  }
  setTimeout(() => safeSetText(copyStatus, ''), 3000);
}

function downloadExample() {
  if (!generatedExample) {
    safeSetText(copyStatus, 'Сначала сформируйте .env.example');
    return;
  }
  const blob = new Blob([generatedExample], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '.env.example';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* =========================================================
   Инициализация событий
   ========================================================= */

btnSample.addEventListener('click', () => {
  envInput.value = SAMPLE_ENV;
});

btnValidate.addEventListener('click', runValidation);

btnGenerate.addEventListener('click', runGenerate);

document.querySelectorAll('input[name="filter"]').forEach(radio => {
  radio.addEventListener('change', renderTable);
});

btnCopy.addEventListener('click', copyExample);

btnDownload.addEventListener('click', downloadExample);