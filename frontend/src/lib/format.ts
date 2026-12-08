const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const shortDateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: '2-digit',
});

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

export function formatShortDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : shortDateFormatter.format(date);
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return 'Never';
  const date = new Date(value).getTime();
  if (Number.isNaN(date)) return 'Never';

  const diff = Date.now() - date;
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatShortDate(value!);
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)}h`;
  return `${(seconds / 86400).toFixed(1)}d`;
}

export function formatUptime(value: number | null | undefined): string {
  return value === null || value === undefined ? 'No data' : `${value.toFixed(2)}%`;
}

export function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return value >= 1000 ? `${(value / 1000).toFixed(2)}s` : `${value}ms`;
}

export function intervalLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  return `${Math.round(seconds / 60)}m`;
}

export function statusTone(status: string): 'success' | 'danger' | 'warning' | 'muted' {
  if (status === 'up' || status === 'operational' || status === 'resolved') return 'success';
  if (status === 'down' || status === 'error' || status === 'timeout' || status === 'open') return 'danger';
  if (status === 'paused' || status === 'acknowledged' || status === 'unknown') return 'warning';
  return 'muted';
}

export function formatErrorCategory(_status: string, errorMessage: string | null): string {
  if (!errorMessage) return 'Other';
  const lowered = errorMessage.toLowerCase();

  // Timeout checks
  if (/timeout|timed out|exceeded/.test(lowered)) {
    return 'Timeout';
  }

  // HTTP error codes - check for common patterns in error message
  if (/http|500|503|404|403|401|400/.test(lowered)) {
    return 'HTTP error';
  }

  // DNS resolution failure
  if (/\bdns\b/.test(lowered) || /resolution/.test(lowered)) {
    return 'DNS resolution failure';
  }

  // Connection refused
  if (/connection refused|refused/.test(lowered)) {
    return 'Connection refused';
  }

  // Connection reset
  if (/connection reset|reset/.test(lowered)) {
    return 'Connection reset';
  }

  // TLS/SSL failure
  if (/tls|ssl/.test(lowered) || /error/.test(lowered)) {
    return 'TLS/SSL failure';
  }

  // Network failure
  if (/network/.test(lowered)) {
    return 'Network failure';
  }

  // Unexpected response
  if (/unexpected/.test(lowered)) {
    return 'Unexpected response';
  }

  // Other safely classified errors
  return 'Other error';
}