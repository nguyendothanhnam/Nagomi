package com.example.Nagomi;

import com.example.Nagomi.repository.ChannelMessageRepository;
import com.example.Nagomi.repository.PrivateMessageRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.api.core.ApiFutures;
import com.google.cloud.firestore.*;
import io.grpc.Status;
import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ChatIndexFallbackTests {
    final Firestore firestore = mock(Firestore.class);
    final CollectionReference collection = mock(CollectionReference.class);
    final Query outgoing = mock(Query.class, RETURNS_SELF), incoming = mock(Query.class, RETURNS_SELF);
    final Query indexed = mock(Query.class, RETURNS_SELF);
    final AggregateQuery count = mock(AggregateQuery.class);
    final ObjectMapper mapper = new ObjectMapper();

    ChatIndexFallbackTests() {
        when(firestore.collection(anyString())).thenReturn(collection);
        for (var scope : List.of(outgoing, incoming)) {
            when(scope.orderBy(anyString(), any(Query.Direction.class))).thenReturn(indexed);
            when(scope.orderBy(anyString())).thenReturn(indexed);
            when(scope.whereGreaterThan(eq("id"), any())).thenReturn(indexed);
            when(scope.whereLessThan(eq("id"), any())).thenReturn(indexed);
        }
        when(indexed.count()).thenReturn(count);
        var failure = Status.FAILED_PRECONDITION.withDescription("The query requires an index.").asRuntimeException();
        when(indexed.get()).thenReturn(ApiFutures.immediateFailedFuture(failure));
        when(count.get()).thenReturn(ApiFutures.immediateFailedFuture(failure));
    }

    @SafeVarargs
    final void snapshot(Query scope, Map<String,Object>... rows) {
        QuerySnapshot snapshot = mock(QuerySnapshot.class);
        var documents = java.util.Arrays.stream(rows).map(row -> {
            var document = mock(QueryDocumentSnapshot.class);
            when(document.getId()).thenReturn(row.get("id").toString());
            when(document.getData()).thenReturn(row);
            return document;
        }).toList();
        when(snapshot.getDocuments()).thenReturn(documents);
        when(scope.get()).thenReturn(ApiFutures.immediateFuture(snapshot));
    }

    PrivateMessageRepository privateRepo() {
        when(collection.whereEqualTo("senderId", 1L)).thenReturn(outgoing);
        when(collection.whereEqualTo("senderId", 2L)).thenReturn(incoming);
        snapshot(outgoing, Map.of("id", 7L, "senderId", 1L, "receiverId", 2L), Map.of("id", 3L, "senderId", 1L, "receiverId", 2L));
        snapshot(incoming, Map.of("id", 9L, "senderId", 2L, "receiverId", 1L), Map.of("id", 5L, "senderId", 2L, "receiverId", 1L));
        return new PrivateMessageRepository(firestore, mapper);
    }

    ChannelMessageRepository channelRepo() {
        when(collection.whereEqualTo("channel.id", 10L)).thenReturn(outgoing);
        snapshot(outgoing,
                Map.of("id", 9L, "sender", Map.of("id", 1L), "mentions", List.of()),
                Map.of("id", 7L, "sender", Map.of("id", 2L), "mentions", List.of(1L)),
                Map.of("id", 3L, "sender", Map.of("id", 2L), "mentions", List.of(1L)));
        return new ChannelMessageRepository(firestore, mapper);
    }

    @Test void privatePagesRetainBothDirectionsOrderAndExclusiveCursor() {
        var repo = privateRepo();
        assertEquals(List.of(9L, 7L), repo.page(1L, 2L, null, 2).stream().map(m -> m.getId()).toList());
        assertEquals(List.of(5L, 3L), repo.page(1L, 2L, 7L, 2).stream().map(m -> m.getId()).toList());
        verify(outgoing, atLeastOnce()).whereEqualTo("receiverId", 2L);
        verify(incoming, atLeastOnce()).whereEqualTo("receiverId", 1L);
        verify(collection, never()).get();
    }
    @Test void privateNewerAndUnreadPreserveBoundsAndDirection() {
        var repo = privateRepo();
        assertEquals(List.of(7L, 9L), repo.newer(1L, 2L, 5L, 5).stream().map(m -> m.getId()).toList());
        assertEquals(1L, repo.unread(1L, 2L, 5));
    }
    @Test void channelPagesPreserveOrderLimitAndExclusiveCursor() {
        var repo = channelRepo();
        assertEquals(List.of(9L, 7L), repo.page(10L, null, 2).stream().map(m -> m.getId()).toList());
        assertEquals(List.of(3L), repo.page(10L, 7L, 2).stream().map(m -> m.getId()).toList());
        verify(collection, never()).get();
    }
    @Test void channelNewerUnreadAndMentionsUseOnlyMessagesAfterCursor() {
        var repo = channelRepo();
        assertEquals(List.of(7L, 9L), repo.newer(10L, 3L, 5).stream().map(m -> m.getId()).toList());
        assertEquals(1L, repo.unread(10L, 1L, 3));
        assertEquals(1L, repo.unreadMentions(10L, 1L, 3));
    }
    @Test void unrelatedFirestoreFailuresArePropagatedWithoutFallbackReads() {
        var repo = channelRepo();
        when(indexed.get()).thenReturn(ApiFutures.immediateFailedFuture(Status.UNAVAILABLE.withDescription("offline").asRuntimeException()));
        assertThrows(IllegalStateException.class, () -> repo.page(10L, null, 2));
        verify(outgoing, never()).get();
    }
}
