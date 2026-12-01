package com.localcart.service;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class MendeleyReferenceDatasetImportServiceTest {

    @Test
    void parsesQuotedCommasEscapedQuotesAndNewlines() {
        String csv = "id,name,notes\r\n"
                + "1,\"Chips, salted\",\"Contains \"\"salt\"\"\"\r\n"
                + "2,\"line one\nline two\",plain\r\n";

        List<List<String>> rows = MendeleyReferenceDatasetImportService.parseCsv(csv);

        assertEquals(3, rows.size());
        assertEquals(List.of("id", "name", "notes"), rows.get(0));
        assertEquals(List.of("1", "Chips, salted", "Contains \"salt\""), rows.get(1));
        assertEquals(List.of("2", "line one\nline two", "plain"), rows.get(2));
    }

    @Test
    void rejectsUnterminatedQuotedField() {
        assertThrows(
                com.localcart.exception.BadRequestException.class,
                () -> MendeleyReferenceDatasetImportService.parseCsv("id,name\n1,\"unfinished")
        );
    }

    @Test
    void acceptsCarriageReturnLineEndings() {
        List<List<String>> rows = MendeleyReferenceDatasetImportService.parseCsv("id,name\r1,rice\r2,poha\r");
        assertEquals(3, rows.size());
        assertEquals(List.of("2", "poha"), rows.get(2));
    }
}
