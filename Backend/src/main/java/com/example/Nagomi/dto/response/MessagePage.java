package com.example.Nagomi.dto.response;

import java.util.List;

/** Items are newest first. A search may return no matches with a continuation cursor. */
public record MessagePage<T>(List<T> items, Long nextBefore, boolean hasMore) {}
