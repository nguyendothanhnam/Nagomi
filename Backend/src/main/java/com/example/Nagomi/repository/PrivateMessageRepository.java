package com.example.Nagomi.repository;

import com.example.Nagomi.model.PrivateMessage;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.firestore.Firestore;
import org.springframework.stereotype.Repository;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;

@Repository
public class PrivateMessageRepository extends FirestoreRepository<PrivateMessage> {
    private com.google.cloud.firestore.Query direction(Long sender, Long receiver) {
        return firestore.collection("private_messages").whereEqualTo("senderId", sender).whereEqualTo("receiverId", receiver);
    }

    public List<PrivateMessage> page(Long userId, Long peerId, Long before, int limit) {
        return withIndexFallback(() -> java.util.stream.Stream.of(direction(userId, peerId), direction(peerId, userId))
                .flatMap(query -> await((before == null ? query : query.whereLessThan("id", before))
                        .orderBy("id", com.google.cloud.firestore.Query.Direction.DESCENDING).limit(limit).get())
                        .getDocuments().stream().map(this::fromSnapshot))
                .collect(java.util.stream.Collectors.toMap(PrivateMessage::getId, m -> m, (a,b) -> a)).values().stream()
                .sorted(Comparator.comparing(PrivateMessage::getId).reversed()).limit(limit).toList(),
                () -> conversation(userId, peerId).stream().filter(m -> before == null || m.getId() < before)
                        .sorted(Comparator.comparing(PrivateMessage::getId).reversed()).limit(limit).toList());
    }

    public List<PrivateMessage> newer(Long userId, Long peerId, Long after, int limit) {
        return withIndexFallback(() -> java.util.stream.Stream.of(direction(userId, peerId), direction(peerId, userId))
                .flatMap(query -> await(query.whereGreaterThan("id", after).orderBy("id").limit(limit).get())
                        .getDocuments().stream().map(this::fromSnapshot))
                .collect(java.util.stream.Collectors.toMap(PrivateMessage::getId, m -> m, (a,b) -> a)).values().stream()
                .sorted(Comparator.comparing(PrivateMessage::getId)).limit(limit).toList(),
                () -> conversation(userId, peerId).stream().filter(m -> m.getId() > after)
                        .sorted(Comparator.comparing(PrivateMessage::getId)).limit(limit).toList());
    }

    public long unread(Long userId, Long peerId, long after) {
        return withIndexFallback(() -> await(direction(peerId, userId).whereGreaterThan("id", after).count().get()).getCount(),
                () -> await(direction(peerId, userId).get()).getDocuments().stream().map(this::fromSnapshot).filter(m -> m.getId() > after).count());
    }

    private List<PrivateMessage> conversation(Long userId, Long peerId) {
        return java.util.stream.Stream.of(direction(userId, peerId), direction(peerId, userId))
                .flatMap(query -> await(query.get()).getDocuments().stream().map(this::fromSnapshot))
                .collect(java.util.stream.Collectors.toMap(PrivateMessage::getId, m -> m, (a,b) -> a)).values().stream().toList();
    }
    public PrivateMessageRepository(Firestore firestore, ObjectMapper mapper) {
        super(firestore, mapper, "private_messages", PrivateMessage.class, PrivateMessage::getId, PrivateMessage::setId);
    }

    public List<PrivateMessage> findChatHistory(Long user1, Long user2) {
        var messages = new LinkedHashMap<Long, PrivateMessage>();
        findWhere("senderId", user1).stream().filter(m -> user2.equals(m.getReceiverId())).forEach(m -> messages.put(m.getId(), m));
        findWhere("senderId", user2).stream().filter(m -> user1.equals(m.getReceiverId())).forEach(m -> messages.put(m.getId(), m));
        return messages.values().stream().sorted(Comparator.comparing(PrivateMessage::getId)).toList();
    }
}
