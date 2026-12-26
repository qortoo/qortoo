### List complexity

N counts retained entries including tombstones. B counts elements per call. Vec holds live values only. Assume fixed-size values and amortized growth.

| Local operation | Qortoo List | Rust Vec |
| --- | --- | --- |
| Get, Update | O(log(N + 2)) | O(1) |
| Delete | O(log(N + 2)) | O(N) worst case |
| Insert, InsertMany | O(B log(N + B + 1)) | O(N + B) for a single splice |
| ToJSON | O(N) | O(N) |

A Vec shifts the suffix on insertion and removal. Appending one element takes amortized O(1). List Get returns shared handles before decoding. The native comparison includes decoding to owned strings. JSON output also costs time and space proportional to output bytes.

### List ranges and positions

**Front, Middle and End** describe where the writer edits the visible List. An insert at End appends. For reads, updates and deletes, End selects the last valid range.

For local range calls, **S** counts entries from the first requested value through the last, including tombstones. Reading two adjacent visible values with three tombstones between them gives B = 2 and S = 5.

| Local operation | Time |
| --- | --- |
| GetMany on a partial range, UpdateMany | O(log(N + 2) + S + B) |
| DeleteMany | O(S + B log(N + 2)) |
| GetMany on the entire nonempty List | O(N) |

A local insert finds its predecessor by position. Its timestamp is newer than all the insertions the writer has seen, so it can link the new elements immediately after that predecessor.

### Applying a remote List change

The receiver applies one decoded operation using element IDs. This step runs inside sync. The local throughput charts exclude it. Reads produce no remote operation.

| Remote operation | Time |
| --- | --- |
| Insert | O(S + B log(N + B + 1)) |
| Update | Expected O(B) |
| Delete | O(B log(N + 2)) plus GC registration |

For **remote Insert**, S counts successors examined to order concurrent insertions. If two writers insert after the same element, the receiver may need to pass one writer’s insert before placing the other. A batch can add many successors at once. Scanning thousands of entries is a stress case. Its frequency depends on editing patterns and delivery order.

Remote Update and Delete look up each target directly by ID. A deletion also updates the position index and registers newly approved tombstones for garbage collection (GC).
