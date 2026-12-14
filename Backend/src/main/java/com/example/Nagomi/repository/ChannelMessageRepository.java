package com.example.Nagomi.repository;

import com.example.Nagomi.model.ChannelMessage;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.firestore.Firestore;
import org.springframework.stereotype.Repository;

import java.util.Comparator;
import java.util.List;

@Repository
public class ChannelMessageRepository extends FirestoreRepository<ChannelMessage> {
    public List<ChannelMessage> page(Long channelId, Long before, int limit) {
        return withIndexFallback(() -> indexedPage(channelId, before, limit),
                () -> findWhere("channel.id", channelId).stream().filter(m -> before == null || m.getId() < before)
                        .sorted(Comparator.comparing(ChannelMessage::getId).reversed()).limit(limit).toList());
    }

    private List<ChannelMessage> indexedPage(Long channelId, Long before, int limit) {
        com.google.cloud.firestore.Query query = firestore.collection("channel_messages").whereEqualTo("channel.id", channelId);
        if (before != null) query = query.whereLessThan("id", before);
        return await(query.orderBy("id", com.google.cloud.firestore.Query.Direction.DESCENDING).limit(limit).get())
                .getDocuments().stream().map(this::fromSnapshot).toList();
    }

    public List<ChannelMessage> newer(Long channelId, Long after, int limit) {
        return withIndexFallback(() -> await(firestore.collection("channel_messages").whereEqualTo("channel.id", channelId).whereGreaterThan("id", after)
                .orderBy("id").limit(limit).get()).getDocuments().stream().map(this::fromSnapshot).toList(),
                () -> findWhere("channel.id", channelId).stream().filter(m -> m.getId() > after)
                        .sorted(Comparator.comparing(ChannelMessage::getId)).limit(limit).toList());
    }

    public long unread(Long channelId, Long userId, long after) {
        return withIndexFallback(() -> indexedUnread(channelId, userId, after),
                () -> findWhere("channel.id", channelId).stream().filter(m -> m.getId() > after && !userId.equals(m.getSender().getId())).count());
    }

    private long indexedUnread(Long channelId, Long userId, long after) {
        var query = firestore.collection("channel_messages").whereEqualTo("channel.id", channelId).whereGreaterThan("id", after);
        long total = await(query.count().get()).getCount();
        long own = await(query.whereEqualTo("sender.id", userId).count().get()).getCount();
        return Math.max(0, total - own);
    }

    public long unreadMentions(Long channelId, Long userId, long after) {
        return withIndexFallback(() -> await(firestore.collection("channel_messages").whereEqualTo("channel.id", channelId).whereGreaterThan("id", after)
                .whereArrayContains("mentions", userId).count().get()).getCount(),
                () -> findWhere("channel.id", channelId).stream().filter(m -> m.getId() > after && m.getMentions() != null && m.getMentions().contains(userId)).count());
    }
    public ChannelMessageRepository(Firestore firestore, ObjectMapper mapper) {
        super(firestore, mapper, "channel_messages", ChannelMessage.class, ChannelMessage::getId, ChannelMessage::setId);
    }

    public List<ChannelMessage> findByChannelIdOrderByIdAsc(Long channelId) {
        return findWhere("channel.id", channelId).stream().sorted(Comparator.comparing(ChannelMessage::getId)).toList();
    }
}
