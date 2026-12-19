/**
 * تسجيل العملاء — فرع شبرا
 * سكريبت شيت «اوبر - شبرا»، بيعمل حاجتين بس:
 *   1) بيسجل التسجيل في تاب البيانات (الشيت هو قاعدة البيانات).
 *   2) بيحفظ نسخة JSON لكل تسجيل في أرشيف شهري على درايف.
 *
 * واجهة العميل على GitHub Pages، والكلام بينها وبين السكريبت JSON:
 *   GET  ?action=terms[&callback=fn]   → الشروط من تاب «الشروط»
 *   GET  ?action=status[&callback=fn]  → التسجيل مفتوح ولا مقفول + رسالة الصيانة
 *   POST /exec  {name, phone, car, service, odometer, termsAccepted, feeAccepted}
 *                                       → {ok:true, time} أو {ok:false, reason}
 *
 * مفيش صفحة إدارة هنا ومفيش كود دخول: ده فرع العملاء بس.
 */

/** معرّف صورة الشروط (اختياري) */
const TERMS_IMAGE_ID = '';

/** شيت الفرع (نفس الشيت اللي فيه البيانات والشروط والإعدادات) */
const TERMS_SHEET_ID = '1hZ44XOaFODwSKfTpF1qBSNyyaxBlqHIzbVNw7d1OTjY';

/** اسم تاب الشروط */
const TERMS_TAB = 'الشروط';

/** اسم تاب البيانات */
const SHEET_NAME = 'اوبر';

/** إصدار الـ API */
const API_VERSION = 'v1';

/** خيارات الخدمة */
const SERVICE_UBERX = 'أوبر إكس';
const SERVICE_COMFORT = 'أوبر كومفورت';
const SERVICE_OPTIONS = [SERVICE_UBERX, SERVICE_COMFORT];

/** تاب الإعدادات: مفتاح فتح/غلق التسجيل ورسالة الصيانة */
const SETTINGS_TAB = 'الإعدادات';
const STATE_OPEN = 'مفتوح';
const STATE_CLOSED = 'مغلق';
const DEFAULT_CLOSED_MESSAGE = 'التسجيل تحت الصيانة حاليًا، جرّب تاني بعد شوية';

/** مجلد الأرشيف على درايف (مجلد الفرع، منفصل عن فرع ناسيتا) */
const ARCHIVE_FOLDER = 'أرشيف تسجيل العملاء - شبرا';

/** بادئة اسم ملف الأرشيف الشهري */
const ARCHIVE_PREFIX = 'submissions-';

/** تاب احتياطي بيتكتب فيه أي تسجيل فشل أرشفته */
const FALLBACK_TAB = 'أرشيف احتياطي';

/** مفاتيح صفوف تاب الإعدادات */
const SETTING_ARCHIVE_STATE = 'حالة الأرشفة';
const SETTING_ARCHIVE_LAST = 'آخر تسجيل مؤرشف';
const SETTING_ARCHIVE_FAILS = 'مرات فشل الأرشفة';
const SETTING_NOTE = 'ملاحظة';

/** عنوان صفحة التسجيل على GitHub Pages */
const PAGE_URL = 'https://saadahmedfood.github.io/nacita-shubra-intake/';

/** عناوين الأعمدة */
const HEADERS = [
  'الاسم',
  'رقم التليفون',
  'رقم السيارة',
  'قرأت الشروط',
  'وقت التسجيل',
  'موافقة رسوم الفحص',
  'الخدمة',
  'قراءة العداد (كم)',
  'رقم التسجيل'
];

/**
 * الشروط والحالة للصفحة، وأي حاجة تانية بترجّع لينك الصفحة.
 */
function doGet(e) {
  var params = (e && e.parameter) || {};
  var action = String(params.action || '').trim();

  if (action === 'terms') {
    var terms = getTerms();
    return jsonOut_({
      ok: terms.ok === true,
      api: API_VERSION,
      reason: terms.reason || '',
      groups: terms.groups || [],
      image: terms.image || null
    }, params.callback);
  }

  if (action === 'status') {
    var st = getSettings_();
    return jsonOut_({
      ok: st.ok === true,
      api: API_VERSION,
      open: st.open !== false,
      message: st.message || ''
    }, params.callback);
  }

  if (action === 'ping') {
    return jsonOut_({ ok: true, api: API_VERSION }, params.callback);
  }

  if (action === 'archive_selftest') {
    var probe = { ok: false, api: API_VERSION };
    try {
      var af = getArchiveFolder_();
      probe.ok = true;
      probe.folder = af.getName();
      probe.folder_id = af.getId();
      probe.url = af.getUrl();
      probe.archive = archiveStatus_();
    } catch (perr) {
      probe.error = String((perr && perr.message) ? perr.message : perr);
    }
    return jsonOut_(probe, params.callback);
  }

  return HtmlService.createHtmlOutput(
    '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>تسجيل العملاء</title></head>' +
    '<body style="margin:0;font-family:Tahoma,Arial,sans-serif;background:#1AAB4E;color:#fff;' +
    'text-align:center;padding:48px 22px;line-height:1.9">' +
    '<h2 style="font-size:20px;margin:0 0 10px">صفحة التسجيل</h2>' +
    '<p style="font-size:15px;margin:0 0 6px">افتح الصفحة من اللينك:</p>' +
    '<p style="font-size:14px;word-break:break-all"><a href="' + PAGE_URL + '" ' +
    'style="color:#fff;font-weight:bold">' + PAGE_URL + '</a></p>' +
    '</body></html>'
  ).setTitle('تسجيل العملاء').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * استقبال تسجيل من صفحة GitHub Pages.
 * JSON في البودي (أو فورم عادي)، والرد JSON.
 */
function doPost(e) {
  var data = readPayload_(e);
  var result = submit_(data);
  result.api = API_VERSION;

  // لو الأرشفة فشلت، بنحاول تاني على طول قبل ما نرد.
  if (result && result.ok === true && result.archived === false) {
    try {
      retryPending();
    } catch (ignore) {}
  }

  if (data && String(data.iframe || '') === '1') {
    return HtmlService.createHtmlOutput(iframeBridge_(result))
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  return jsonOut_(result, '');
}

/**
 * بيعيد محاولة أرشفة أي تسجيل فشل (بيتنده بعد كل تسجيل، وكل نص ساعة من التريجر).
 */
function retryPending() {
  var sheet;
  try {
    sheet = SpreadsheetApp.openById(TERMS_SHEET_ID).getSheetByName(FALLBACK_TAB);
  } catch (err) {
    return { ok: false, reason: 'read_failed' };
  }
  if (!sheet) return { ok: true, retried: 0, left: 0 };

  var last = sheet.getLastRow();
  if (last < 2) return { ok: true, retried: 0, left: 0 };

  if (!cleanText_(sheet.getRange(1, 4).getValue())) {
    sheet.getRange(1, 4).setValue('حالة الإعادة');
  }
  var width = Math.max(sheet.getLastColumn(), 4);
  var values = sheet.getRange(2, 1, last - 1, width).getValues();
  var done = 0;
  var left = 0;
  for (var i = 0; i < values.length; i++) {
    var status = cleanText_(values[i][3]);
    if (status === 'تم') continue;
    var rec = null;
    try {
      rec = JSON.parse(String(values[i][1] || ''));
    } catch (e) {
      rec = null;
    }
    if (!rec || !rec.id) { left++; continue; }
    try {
      archiveSubmission_(rec);
      sheet.getRange(i + 2, 4).setValue('تم ' + nowStamp_());
      done++;
    } catch (err2) {
      left++;
    }
  }

  if (done > 0 || left > 0) {
    setSettingSafe_(SETTING_ARCHIVE_STATE, left > 0 ? ('شغالة — لسه ' + left + ' محاولة فاشلة') : 'شغالة');
    setSettingSafe_(SETTING_ARCHIVE_LAST, nowStamp_());
    setSettingSafe_(SETTING_ARCHIVE_FAILS, left);
  }
  return { ok: true, retried: done, left: left };
}

/** بيتأكد إن فيه تريجر كل نص ساعة لإعادة المحاولة */
function ensureArchiveTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'retryPending') return true;
  }
  ScriptApp.newTrigger('retryPending').timeBased().everyMinutes(30).create();
  return true;
}

function cleanText_(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

/**
 * بترجّع صورة الشروط كـ data URL (لو فيه معرّف صورة متسجّل).
 */

function getTermsImage() {
  if (!TERMS_IMAGE_ID) {
    return { ok: false, reason: 'not_configured' };
  }
  try {
    var blob = DriveApp.getFileById(TERMS_IMAGE_ID).getBlob();
    var type = blob.getContentType() || 'image/png';
    if (type.indexOf('image/') !== 0) {
      return { ok: false, reason: 'not_an_image' };
    }
    return {
      ok: true,
      dataUrl: 'data:' + type + ';base64,' + Utilities.base64Encode(blob.getBytes())
    };
  } catch (err) {
    return { ok: false, reason: 'not_found' };
  }
}

/**
 * بتقرا الشروط من تاب الشروط وترجّعها مجموعات:
 * كل بند بعنوانه، وتحته سطور القواعد (❌ رفض / ✅ قبول).
 * القراءة وقت الطلب، فأي تعديل في التاب بيظهر في الفورم فورًا.
 */

function getTerms() {
  var image = null;
  if (TERMS_IMAGE_ID) {
    var img = getTermsImage();
    if (img && img.ok) image = img.dataUrl;
  }

  var groups = [];
  try {
    var ss = SpreadsheetApp.openById(TERMS_SHEET_ID);
    var sheet = ss.getSheetByName(TERMS_TAB);
    if (!sheet) {
      return { ok: false, reason: 'no_terms', groups: [], image: image };
    }
    var lastRow = sheet.getLastRow();
    if (lastRow < 1) {
      return { ok: false, reason: 'empty_sheet', groups: [], image: image };
    }

    var values = sheet.getRange(1, 1, lastRow, 9).getValues();
    for (var i = 0; i < values.length; i++) {
      var row = values[i];
      var name = cleanText_(row[0]);
      var mark = cleanText_(row[2]);

      var parts = [];
      for (var c = 3; c < row.length; c++) {
        var cell = cleanText_(row[c]);
        if (cell) parts.push(cell);
      }
      var text = parts.join(' — ');

      if (name.charAt(0) === '#') {
        groups.push({
          title: name.replace(/^#+\s*/, ''),
          lines: []
        });
        if (text) {
          groups[groups.length - 1].lines.push({ label: '', mark: mark, text: text });
        }
        continue;
      }

      if (!groups.length) continue;
      if (!name && !text) continue;

      groups[groups.length - 1].lines.push({ label: name, mark: mark, text: text });
    }
  } catch (err) {
    return { ok: false, reason: 'terms_failed', groups: [], image: image };
  }

  return { ok: groups.length > 0, groups: groups, image: image };
}

/**
 * بتضيف سطر واحد في تاب البيانات.
 * data: { name, phone, car, termsAccepted, feeAccepted, service }
 */

function submit_(data) {
  // التسجيل مقفول؟ بنرفض على السيرفر حتى لو الصفحة كانت مفتوحة قبل الغلق.
  var settings = getSettings_();
  if (settings.open === false) {
    return {
      ok: false,
      reason: 'closed',
      message: settings.message || DEFAULT_CLOSED_MESSAGE
    };
  }

  var name = String((data && data.name) || '').trim();
  var phone = String((data && data.phone) || '').trim();
  var car = String((data && data.car) || '').trim();

  var termsOk = data && (data.termsAccepted === true || data.termsAccepted === 'true');
  var feeOk = data && (data.feeAccepted === true || data.feeAccepted === 'true');

  // الخدمة: لو الصفحة القديمة ما بعتتهاش، بنسجّل أوبر إكس افتراضيًا.
  var service = cleanText_((data && data.service) || '');
  if (!service) service = SERVICE_UBERX;
  if (SERVICE_OPTIONS.indexOf(service) < 0) {
    return { ok: false, reason: 'bad_service' };
  }

  // قراءة العداد: أرقام بس، وفاضية مسموحة.
  var odometer = cleanText_((data && data.odometer) || '');
  if (odometer && !/^\d{1,9}$/.test(odometer)) {
    return { ok: false, reason: 'bad_odometer' };
  }

  if (!name || !phone || !car) {
    return { ok: false, reason: 'missing_fields' };
  }
  if (!termsOk) {
    return { ok: false, reason: 'terms_not_accepted' };
  }
  if (!feeOk) {
    return { ok: false, reason: 'fee_not_accepted' };
  }
  if (name.length > 100 || phone.length > 30 || car.length > 60) {
    return { ok: false, reason: 'too_long' };
  }

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    return { ok: false, reason: 'busy' };
  }

  try {
    var sheet = getDataSheet_();
    var stamp = Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      'yyyy/MM/dd HH:mm:ss'
    );
    var recordId = Utilities.getUuid();
    sheet.appendRow([
      name,
      textCell_(phone),
      textCell_(car),
      'نعم',
      stamp,
      'نعم',
      service,
      odometer ? Number(odometer) : '',
      recordId
    ]);
    // نخلي التليفون ورقم العربية نص، عشان الصفر اللي في الأول ميتشالش
    // وعشان أي قيمة بتبدأ بـ = متتحولش لصيغة.
    var rowIndex = sheet.getLastRow();
    sheet.getRange(rowIndex, 2, 1, 2).setNumberFormat('@');
    sheet.getRange(rowIndex, 9).setNumberFormat('@');

    // الأرشيف: التسجيل بيتحفظ في الشيت الأول، وبعدها نسخة JSON على درايف.
    // لو الأرشفة فشلت، التسجيل بيفضل في الشيت والفشل بيظهر في تاب الإعدادات.
    var archived = archiveSafe_({
      id: recordId,
      time: stamp,
      name: name,
      phone: phone,
      car: car,
      service: service,
      odometer: odometer ? Number(odometer) : '',
      terms: true,
      fee: true,
      source: 'web',
      row: rowIndex
    });

    return { ok: true, time: stamp, service: service, odometer: odometer, archived: archived === true };
  } catch (err) {
    return { ok: false, reason: 'save_failed' };
  } finally {
    lock.releaseLock();
  }
}

/**
 * بترجّع تاب «الإعدادات» وتنشئه لو مش موجود:
 * B1 = مفتوح / مغلق (قائمة اختيار)، B2 = رسالة الصيانة.
 */

function getSettingsSheet_() {
  var ss = SpreadsheetApp.openById(TERMS_SHEET_ID);
  var sheet = ss.getSheetByName(SETTINGS_TAB);
  if (sheet) return sheet;

  sheet = ss.insertSheet(SETTINGS_TAB);
  sheet.getRange(1, 1).setValue('حالة التسجيل');
  sheet.getRange(1, 2).setValue(STATE_OPEN);
  sheet.getRange(2, 1).setValue('رسالة الصيانة');
  sheet.getRange(2, 2).setValue(DEFAULT_CLOSED_MESSAGE);
  sheet.getRange(4, 1).setValue('اختار «مغلق» في B1 عشان توقف التسجيل، و«مفتوح» عشان تفتحه. النص اللي في B2 هو اللي بيظهر للعميل وهو مقفول.');
  sheet.getRange(1, 1, 4, 2).setWrap(true).setVerticalAlignment('middle');
  sheet.setColumnWidth(1, 160);
  sheet.setColumnWidth(2, 420);
  sheet.getRange(2, 2).setWrap(true);

  var rule = SpreadsheetApp.newDataValidation()
    .requireValueInList([STATE_OPEN, STATE_CLOSED], true)
    .setAllowInvalid(false)
    .setHelpText('اختار مفتوح أو مغلق')
    .build();
  sheet.getRange(1, 2).setDataValidation(rule);
  return sheet;
}

/**
 * بتقرا حالة التسجيل ورسالة الصيانة من تاب الإعدادات في كل طلب.
 * لو حصل خطأ في القراءة، بنسيب التسجيل مفتوح عشان الشغل ميقفش.
 */

function getSettings_() {
  try {
    var sheet = getSettingsSheet_();
    var state = cleanText_(sheet.getRange(1, 2).getValue());
    var message = String(sheet.getRange(2, 2).getValue() || '').trim();
    if (!message) message = DEFAULT_CLOSED_MESSAGE;
    return {
      ok: true,
      open: state !== STATE_CLOSED,
      state: state,
      message: message
    };
  } catch (err) {
    return { ok: false, open: true, state: '', message: '' };
  }
}

/**
 * بتحوّل القيمة لنص يتخزن زي ما هو: الفاصلة العليا بتخلي شيتات Google
 * تعتبره نص من غير ما تعرضها، والصفر اللي في الأول بيفضل موجود.
 */

function textCell_(value) {
  var s = String(value === null || value === undefined ? '' : value);
  if (s.charAt(0) === "'") return s;
  return "'" + s;
}

/**
 * بترجّع تاب البيانات، وتكتب سطر العناوين لو التاب فاضي
 * أو لو العمود الأخير في العناوين لسه فاضي.
 */

function getDataSheet_() {
  var ss = SpreadsheetApp.openById(TERMS_SHEET_ID);
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.getSheets()[0];
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  } else {
    var lastCol = HEADERS.length;
    var lastHeader = String(sheet.getRange(1, lastCol).getValue() || '').trim();
    if (!lastHeader) {
      sheet.getRange(1, lastCol).setValue(HEADERS[lastCol - 1]);
    }
  }
  return sheet;
}
/**
 * ============================================================
 *  صفحة العرض + الأرشيف الشهري على درايف
 * ============================================================
 */

/** بصمة وقت موحّدة */

function nowStamp_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm:ss');
}

/**
 * بتتأكد إن صفوف صفحة العرض والأرشيف موجودة في تاب الإعدادات،
 * وبتضيف اللي ناقص من غير ما تلمس اللي موجود.
 */

function ensureSettingsRows_(sheet) {
  var rows = [
    [SETTING_ARCHIVE_STATE, 'لسه مفيش أرشيف'],
    [SETTING_ARCHIVE_LAST, ''],
    [SETTING_ARCHIVE_FAILS, 0],
    [SETTING_NOTE, 'لو الأرشفة فشلت هتلاقي السبب في «حالة الأرشفة» وعدد المرات في «مرات فشل الأرشفة». التسجيل نفسه بيفضل في تاب البيانات، والسكريبت بيعيد المحاولة لوحده كل نص ساعة.']
  ];
  var last = Math.max(sheet.getLastRow(), 1);
  var scan = Math.max(last, rows.length + 2);
  var values = sheet.getRange(1, 1, scan, 1).getValues();
  var used = {};
  var i;
  for (i = 0; i < values.length; i++) {
    var v = cleanText_(values[i][0]);
    if (v) used[v] = i + 1;
  }
  var next = last + 1;
  var added = false;
  for (i = 0; i < rows.length; i++) {
    if (used[rows[i][0]]) continue;
    sheet.getRange(next, 1).setValue(rows[i][0]);
    sheet.getRange(next, 2).setValue(rows[i][1]);
    next++;
    added = true;
  }
  if (added) {
    sheet.getRange(1, 1, Math.max(next, 1), 2).setVerticalAlignment('middle');
    sheet.setColumnWidth(1, 170);
    sheet.setColumnWidth(2, 430);
    sheet.getRange(1, 2, Math.max(next, 1), 1).setWrap(true);
  }
  return sheet;
}

/** خريطة: اسم الصف ← رقم السطر في تاب الإعدادات */

function settingsRowMap_(sheet) {
  ensureSettingsRows_(sheet);
  var last = Math.max(sheet.getLastRow(), 1);
  var values = sheet.getRange(1, 1, last, 1).getValues();
  var map = {};
  for (var i = 0; i < values.length; i++) {
    var k = cleanText_(values[i][0]);
    if (k && map[k] === undefined) map[k] = i + 1;
  }
  return map;
}

/** بتقرا قيمة من تاب الإعدادات بالاسم */

function getSetting_(label, fallback) {
  try {
    var sheet = getSettingsSheet_();
    var map = settingsRowMap_(sheet);
    var row = map[label];
    if (!row) return fallback;
    var v = sheet.getRange(row, 2).getValue();
    if (v === null || v === undefined || String(v).trim() === '') return fallback;
    return v;
  } catch (err) {
    return fallback;
  }
}

/** بتكتب قيمة في تاب الإعدادات بالاسم، وما بترميش خطأ لو فشلت */

function setSettingSafe_(label, value) {
  try {
    var sheet = getSettingsSheet_();
    var map = settingsRowMap_(sheet);
    var row = map[label];
    if (!row) return false;
    sheet.getRange(row, 2).setValue(value);
    return true;
  } catch (err) {
    return false;
  }
}

/** كود الدخول الحالي لصفحة العرض */

function getArchiveFolder_() {
  var it = DriveApp.getFoldersByName(ARCHIVE_FOLDER);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(ARCHIVE_FOLDER);
}

/**
 * بتضيف سجل واحد لملف الشهر في الأرشيف.
 * الملف بيتقرا وبيتضاف عليه وبيتكتب تاني — جوّه قفل السكريبت،
 * فمفيش تسجيلين بيمسحوا بعض.
 */

function archiveSubmission_(rec) {
  var folder = getArchiveFolder_();
  var month = monthOf_(rec && rec.time) || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
  var name = ARCHIVE_PREFIX + month + '.json';

  var files = folder.getFilesByName(name);
  var file = files.hasNext() ? files.next() : null;
  var doc = { month: month, updated_at: nowStamp_(), count: 0, records: [] };

  if (file) {
    var raw = file.getBlob().getDataAsString();
    var parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      parsed = null;
    }
    if (!parsed || !parsed.records || typeof parsed.records.push !== 'function') {
      // ملف الأرشيف مش مقروء: بنحتفظ بنسخة منه وبنوقف بدل ما نكتب فوقه
      folder.createFile(file.getBlob().setName(
        ARCHIVE_PREFIX + month + '.unreadable-' +
        Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss') + '.json'
      ));
      throw new Error('archive_unreadable');
    }
    doc = parsed;
    doc.month = month;
  }

  var already = false;
  for (var ri = 0; ri < doc.records.length; ri++) {
    if (doc.records[ri] && doc.records[ri].id === rec.id) { already = true; break; }
  }
  if (!already) doc.records.push(rec);
  doc.count = doc.records.length;
  doc.updated_at = nowStamp_();
  var text = JSON.stringify(doc, null, 1);

  if (file) {
    file.setContent(text);
  } else {
    file = folder.createFile(Utilities.newBlob(text, 'application/json', name));
  }
  return file;
}

/**
 * غلاف آمن للأرشفة: ما بيفشّلش التسجيل أبدًا.
 * لو نجحت بيسجّل وقت آخر أرشفة، ولو فشلت بيسجّل السبب في الإعدادات
 * وبيكتب السجل في تاب «أرشيف احتياطي» عشان ما يضيعش.
 */

function archiveSafe_(rec) {
  var stamp = (rec && rec.time) ? rec.time : nowStamp_();
  try {
    archiveSubmission_(rec);
    setSettingSafe_(SETTING_ARCHIVE_STATE, 'شغالة');
    setSettingSafe_(SETTING_ARCHIVE_LAST, stamp);
    return true;
  } catch (err) {
    var msg = String((err && err.message) ? err.message : err || 'unknown');
    noteArchiveFailure_(stamp, msg, rec);
    return false;
  }
}

/** بيسجّل فشل الأرشفة في الإعدادات وفي تاب احتياطي */

function noteArchiveFailure_(stamp, msg, rec) {
  try {
    var sheet = getSettingsSheet_();
    var map = settingsRowMap_(sheet);
    var row = map[SETTING_ARCHIVE_FAILS];
    var fails = row ? Number(sheet.getRange(row, 2).getValue() || 0) : 0;
    if (row) sheet.getRange(row, 2).setValue(fails + 1);
    setSettingSafe_(SETTING_ARCHIVE_STATE, 'فشلت: ' + String(msg).slice(0, 180));
    setSettingSafe_(SETTING_ARCHIVE_LAST, stamp);
  } catch (e) {}

  try {
    var ss = SpreadsheetApp.openById(TERMS_SHEET_ID);
    var fb = ss.getSheetByName(FALLBACK_TAB);
    if (!fb) {
      fb = ss.insertSheet(FALLBACK_TAB);
      fb.appendRow(['وقت التسجيل', 'السجل JSON', 'سبب فشل الأرشفة', 'حالة الإعادة']);
      fb.setColumnWidth(2, 520);
      fb.getRange(1, 1, 1, 4).setFontWeight('bold');
    }
    fb.appendRow([stamp, JSON.stringify(rec), String(msg).slice(0, 250)]);
  } catch (e2) {}
}

/** حالة الأرشيف لعرضها في صفحة العرض */

function archiveStatus_() {
  var out = { folder_url: '', folder_name: '', state: '', last: '', fails: 0 };
  try {
    var sheet = getSettingsSheet_();
    var map = settingsRowMap_(sheet);
    if (map[SETTING_ARCHIVE_STATE]) {
      out.state = cleanText_(sheet.getRange(map[SETTING_ARCHIVE_STATE], 2).getValue());
    }
    if (map[SETTING_ARCHIVE_LAST]) {
      out.last = cleanText_(sheet.getRange(map[SETTING_ARCHIVE_LAST], 2).getValue());
    }
    if (map[SETTING_ARCHIVE_FAILS]) {
      out.fails = Number(sheet.getRange(map[SETTING_ARCHIVE_FAILS], 2).getValue() || 0);
    }
  } catch (err) {}
  try {
    var folder = getArchiveFolder_();
    out.folder_url = folder.getUrl();
    out.folder_name = folder.getName();
  } catch (ferr) {}
  return out;
}

/**
 * إعادة محاولة أرشفة أي تسجيل فشل أرشفته.
 * بيقرا تاب «أرشيف احتياطي» ويعيد كتابة كل سجل لسه ما اتأرشفش،
 * وكل سجل ليه رقم واحد فالإعادة ما بتعملش نسخة مكررة.
 */

function formatCellTime_(value, tz) {
  if (!(value instanceof Date)) return cleanText_(value);
  try {
    return Utilities.formatDate(value, tz || Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm');
  } catch (err) {
    return cleanText_(value);
  }
}

/** بيحدد شهر السجل من نص الوقت بتاعه (yyyy/MM/dd ...) */

function monthOf_(timeText) {
  var t = String(timeText || '');
  var m = t.match(/^(\d{4})\/(\d{2})/);
  if (m) return m[1] + '-' + m[2];
  var m2 = t.match(/^(\d{4})-(\d{2})/);
  if (m2) return m2[1] + '-' + m2[2];
  return '';
}

/** رقم ثابت للسجلات القديمة اللي مالهاش رقم في الشيت */

function legacyId_(rowNum, row) {
  var seed = rowNum + '|' + cleanText_(row[0]) + '|' + cleanText_(row[1]) + '|' + cleanText_(row[4]);
  var dig = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, seed);
  var hex = '';
  for (var i = 0; i < dig.length; i++) {
    var b = (dig[i] < 0 ? dig[i] + 256 : dig[i]).toString(16);
    if (b.length < 2) b = '0' + b;
    hex += b;
  }
  return 'legacy-' + hex.slice(0, 16);
}

/** ملخص الأرشيف: عدد السجلات والمدى الزمني */

function jsonOut_(obj, callback) {
  var body = JSON.stringify(obj);
  var cb = String(callback || '').trim();
  if (cb && /^[A-Za-z_$][A-Za-z0-9_$.]{0,80}$/.test(cb)) {
    return ContentService
      .createTextOutput(cb + '(' + body + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(body)
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * صفحة صغيرة جوّه الـ iframe بتبعت نتيجة التسجيل للأب وتقفل نفسها بصريًا.
 */

function iframeBridge_(result) {
  var json = JSON.stringify(result).replace(/</g, '\\u003c');
  return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<title>تم</title></head><body>' +
    '<script>(function(){var payload=' + json + ';' +
    'try{window.parent.postMessage({source:"uberx-intake",payload:payload},"*");}catch(e){}' +
    '})();</script>' +
    '</body></html>';
}

/**
 * بتنضّف نص الخلية: تشيل المسافات الزيادة وتخلي السطر واحد.
 */

function readPayload_(e) {
  var out = {};
  try {
    if (e && e.postData && e.postData.contents) {
      var parsed = JSON.parse(e.postData.contents);
      if (parsed && typeof parsed === 'object') out = parsed;
    }
  } catch (err) {
    out = {};
  }
  var params = (e && e.parameter) || {};
  for (var k in params) {
    if (Object.prototype.hasOwnProperty.call(params, k) && out[k] === undefined) {
      out[k] = params[k];
    }
  }
  return out;
}

/**
 * بترجّع نص JSON، أو JSONP لو فيه callback آمن.
 */
