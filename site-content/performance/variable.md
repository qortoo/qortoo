### Variable complexity

| Operation | Time |
| --- | --- |
| Get shared handle | O(1) |
| Get including decoding, Set including encoding, ToJSON | O(V) |

V is the encoded value size in bytes. A shared Rust handle keeps its buffer alive. The SDK chart includes decoding the returned value.
