### Counter complexity

| Operation | Time |
| --- | --- |
| GetValue, IncreaseBy | O(1) |
| ToJSON | O(1) |

The integer has a fixed width, so decimal output is bounded. The ordinary value 12345 produces five bytes. The minimum signed 64-bit integer produces twenty bytes and is available as a boundary case.
