// ============================================================
//  SMS E-Receipt System — Google Apps Script Backend
//  File: Code.gs
// ============================================================

/**
 * Entry point — serves the HTML web app.
 */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('SMS E-Receipt — Merchant Dashboard')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ─────────────────────────────────────────────
//  SETTINGS  (PropertiesService)
// ─────────────────────────────────────────────

/**
 * Returns saved settings or sensible defaults.
 */
function getSettings() {
  var props = PropertiesService.getUserProperties();
  return {
    shopName    : props.getProperty('shopName')    || '',
    city        : props.getProperty('city')        || '',
    ocrApiKey   : props.getProperty('ocrApiKey')   || 'helloworld',
    gatewayUrl  : props.getProperty('gatewayUrl')  || 'http://192.168.0.158:8080'
  };
}

/**
 * Saves settings from the UI.
 */
function saveSettings(settings) {
  var props = PropertiesService.getUserProperties();
  props.setProperty('shopName',    settings.shopName    || '');
  props.setProperty('city',        settings.city        || '');
  props.setProperty('ocrApiKey',   settings.ocrApiKey   || 'helloworld');
  props.setProperty('gatewayUrl',  settings.gatewayUrl  || '');
  return { success: true };
}

// ─────────────────────────────────────────────
//  OCR  (OCR.space free API)
// ─────────────────────────────────────────────

/**
 * Sends a base64-encoded image to OCR.space and returns the parsed text.
 * @param {string} base64Data  — full data-URI string, e.g. "data:image/png;base64,..."
 * @param {string} apiKey      — OCR.space API key
 * @returns {object}           — { success, text, error }
 */
function runOcr(base64Data, apiKey) {
  try {
    var key = apiKey || 'helloworld';

    // Strip the data-URI prefix to get only the base64 payload
    var base64Only = base64Data.replace(/^data:[^;]+;base64,/, '');

    var payload = {
      'base64Image'         : 'data:image/png;base64,' + base64Only,
      'language'            : 'eng',
      'isOverlayRequired'   : 'false',
      'detectOrientation'   : 'true',
      'scale'               : 'true',
      'isTable'             : 'true',
      'OCREngine'           : '2'
    };

    var options = {
      method    : 'post',
      payload   : payload,
      headers   : { 'apikey': key },
      muteHttpExceptions: true
    };

    var response = UrlFetchApp.fetch('https://api.ocr.space/parse/image', options);
    var code     = response.getResponseCode();
    var body     = JSON.parse(response.getContentText());

    if (code !== 200) {
      return { success: false, error: 'OCR API returned HTTP ' + code };
    }

    if (body.IsErroredOnProcessing) {
      return { success: false, error: body.ErrorMessage || 'OCR processing error' };
    }

    var text = '';
    if (body.ParsedResults && body.ParsedResults.length > 0) {
      text = body.ParsedResults.map(function(r) { return r.ParsedText; }).join('\n');
    }

    return { success: true, text: text };

  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

// ─────────────────────────────────────────────
//  SMS  (Fast2SMS API)
// ─────────────────────────────────────────────

/**
 * Sends an SMS via Fast2SMS Quick SMS API.
 * @param {string} phoneNumber  — 10-digit Indian mobile number
 * @param {string} message      — SMS text
 * @param {string} apiKey       — Fast2SMS authorization key
 * @returns {object}            — { success, error }
 */
function sendSms(phoneNumber, message, apiKey) {
  try {
    var phone = phoneNumber.replace(/\D/g, '');

    var url = 'https://www.fast2sms.com/dev/bulkV2'
      + '?authorization=' + encodeURIComponent(apiKey)
      + '&route=q'
      + '&message=' + encodeURIComponent(message)
      + '&flash=0'
      + '&numbers=' + phone;

    var options = {
      method             : 'get',
      muteHttpExceptions : true
    };

    var response = UrlFetchApp.fetch(url, options);
    var code     = response.getResponseCode();
    var body     = JSON.parse(response.getContentText());

    if (body['return'] === true) {
      return { success: true };
    } else {
      return { success: false, error: body.message || ('HTTP ' + code + ': ' + response.getContentText()) };
    }

  } catch (e) {
    return { success: false, error: e.toString() };
  }
}
