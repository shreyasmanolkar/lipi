# Proposed: Choose the IME settling guard from device traces

**Status:** Proposed; the physical iOS/Android evidence is still outstanding.

The L03 probe records DOM composition/input events and CM6 document transactions on one monotonic sequence. Its raw path is observational. Its fallback classifier only recognizes a single ASCII insertion at a collapsed cursor with `input.type`; composition and replacement-shaped input stay pass-through. The prototype does not modify document text.

Do not choose a delay-based settling window. The remaining decision is whether each supported device/keyboard ordering gives a reliable transaction marker after `compositionend`, or needs a narrow device-tested fallback. In particular, traces must establish whether the final native transaction is marked `input.type.compose`, whether it can arrive after `compositionend`, and which distinct event proves subsequent fresh typing. If the ordering is uncertain, preserve the exact native result and leave that transaction literal.

Physical run instructions, the trace schema, the prototype guard, and the open evidence matrix are in [L03 results](../../../../probe/L03-RESULTS.md).
