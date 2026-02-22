const SENSITIVE_KEY_REGEX = /(authorization|api[-_]?key|token|secret|mnemonic|password|cookie|set-cookie|x-api-key)/i;

const redactString = (value) => {
  if (typeof value !== 'string') return '[REDACTED]';
  if (value.length <= 8) return '[REDACTED]';
  return `${value.slice(0, 2)}***${value.slice(-2)}`;
};

const sanitizeValue = (value, depth = 0) => {
  if (value === null || value === undefined) return value;
  if (depth > 4) return '[TRUNCATED]';

  if (typeof value === 'string') {
    if (value.length > 1000) return `${value.slice(0, 1000)}...[TRUNCATED]`;
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();

  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }

  if (typeof value === 'object') {
    const output = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_REGEX.test(key)) {
        output[key] = redactString(typeof val === 'string' ? val : String(val ?? ''));
      } else {
        output[key] = sanitizeValue(val, depth + 1);
      }
    }
    return output;
  }

  return String(value);
};

export const sanitizeError = (error) => {
  if (!error) return { message: 'Unknown error' };

  const sanitized = {
    name: error.name,
    message: error.message,
    code: error.code,
    status: error.status,
    stack: error.stack
  };

  if (error.response) {
    sanitized.response = {
      status: error.response.status,
      statusText: error.response.statusText,
      data: sanitizeValue(error.response.data),
      headers: sanitizeValue(error.response.headers)
    };
  }

  if (error.config) {
    sanitized.config = {
      method: error.config.method,
      url: error.config.url,
      timeout: error.config.timeout,
      headers: sanitizeValue(error.config.headers)
    };
  }

  if (error.cause) {
    sanitized.cause = sanitizeValue({
      name: error.cause.name,
      message: error.cause.message,
      code: error.cause.code
    });
  }

  return sanitizeValue(sanitized);
};

export const safeErrorText = (error) => {
  const payload = sanitizeError(error);
  return payload?.message || 'Unknown error';
};
