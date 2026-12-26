function safeErrorStack(error) {
    const stack = error?.stack ||
        `${error?.name || 'Error'}: ${error?.message || 'Unknown error'}`;
    return stack
        .replace(/(mongodb(?:\+srv)?:\/\/)[^@\s]+@/gi, '$1[REDACTED]@')
        .replace(
            /((?:password|passwd|pwd|token|secret)\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s&,;]+)/gi,
            '$1[REDACTED]'
        );
}

module.exports = { safeErrorStack };
