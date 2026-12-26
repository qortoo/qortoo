### Map complexity

| Local operation | Qortoo Map | Rust HashMap |
| --- | --- | --- |
| Get, insert, overwrite, remove | Expected O(1) | Expected O(1) |

Assume fixed-size keys and values, well-distributed hashes and amortized growth. Hashing costs time proportional to key length. The SDK Get benchmark includes decoding. Map JSON export scans allocated capacity, sorts live keys and writes the output bytes.
