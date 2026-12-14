package com.example.Nagomi.repository;

import com.google.cloud.firestore.Firestore;
import org.springframework.stereotype.Repository;
import java.util.*;

@Repository
public class ChatInboxRepository {
    public record Entry(Long userId, String type, Long targetId, Long serverId, String title, long lastReadId, long latestMessageId) {}
    private final Firestore firestore;
    public ChatInboxRepository(Firestore firestore) { this.firestore = firestore; }
    private String key(Long user, String type, Long target) { return user + "_" + type + "_" + target; }
    private <T> T await(com.google.api.core.ApiFuture<T> future) {
        try { return future.get(); }
        catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IllegalStateException(ex); }
        catch (java.util.concurrent.ExecutionException ex) { throw new IllegalStateException("Không thể truy cập hộp thư.", ex.getCause()); }
    }
    public boolean initialized(Long userId) { return await(firestore.collection("chat_inbox_users").document(userId.toString()).get()).exists(); }
    public void initializedUser(Long userId) { await(firestore.collection("chat_inbox_users").document(userId.toString()).set(Map.of("initialized", true))); }

    public List<Entry> entries(Long userId) {
        return await(firestore.collection("chat_inbox").whereEqualTo("userId", userId).get()).getDocuments().stream().map(d ->
            new Entry(d.getLong("userId"), d.getString("type"), d.getLong("targetId"), d.getLong("serverId"), d.getString("title"),
                    Optional.ofNullable(d.getLong("lastReadId")).orElse(0L), Optional.ofNullable(d.getLong("latestMessageId")).orElse(0L))).toList();
    }

    /** Both cursors are monotonic even when devices acknowledge in a different order. */
    public void track(Long userId, String type, Long targetId, Long serverId, String title, long latest, Long readId) {
        var ref = firestore.collection("chat_inbox").document(key(userId, type, targetId));
        await(firestore.runTransaction(tx -> {
            var old = tx.get(ref).get();
            long previousRead = old.exists() && old.getLong("lastReadId") != null ? old.getLong("lastReadId") : 0;
            long previousLatest = old.exists() && old.getLong("latestMessageId") != null ? old.getLong("latestMessageId") : 0;
            Map<String,Object> data = new HashMap<>();
            data.put("userId",userId); data.put("type",type); data.put("targetId",targetId); data.put("serverId",serverId);
            data.put("title",title); data.put("lastReadId",Math.max(previousRead, readId == null ? 0 : readId));
            data.put("latestMessageId",Math.max(previousLatest,latest));
            tx.set(ref,data); return null;
        }));
    }
}
