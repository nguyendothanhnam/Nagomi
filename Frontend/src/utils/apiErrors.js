const meaningfulText = value => typeof value === 'string' && value.trim()
    && !/^\s*(?:\[object Object\]|Internal Server Error|Not Found|Forbidden|Bad Request|Unauthorized)\s*$/i.test(value)
    && !/^\s*<(?:!doctype|html)/i.test(value)
    ? value.trim() : null;

// Spring may return either plain text or a JSON error/ProblemDetail response.
export function getApiErrorMessage(error, fallback = 'Không thể thực hiện yêu cầu. Vui lòng thử lại.', statusMessages = {}) {
    const data = error?.response?.data;
    const message = meaningfulText(data) || meaningfulText(data?.detail) || meaningfulText(data?.message)
        || meaningfulText(data?.error) || meaningfulText(error);
    if (message) return message;
    const status = error?.response?.status;
    if (statusMessages[status]) return statusMessages[status];
    if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
    if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') return 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.';
    if (error?.isAxiosError && !error.response) return 'Không kết nối được máy chủ. Kiểm tra mạng và địa chỉ máy chủ.';
    return status ? `${fallback} (HTTP ${status})` : fallback;
}
