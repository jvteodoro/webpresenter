package webpresenter.protocol;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import org.junit.jupiter.api.Test;

class MessageTypeTest {

    /** Every message the protocol defines has a wire name: a message without one cannot be sent. */
    @Test
    void everyMessageHasAWireName() {
        var registered = Arrays.stream(MessageType.values()).map(MessageType::payloadType).toList();
        for (Class<?> message : Message.class.getPermittedSubclasses()) {
            assertTrue(registered.contains(message), "no MessageType for " + message.getSimpleName());
        }
    }

    @Test
    void seekHasItsWireName() {
        assertEquals(MessageType.SEEK, MessageType.of(new Message.Seek("item", 1000)));
    }
}
