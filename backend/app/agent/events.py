import json
from dataclasses import dataclass


@dataclass(frozen=True)
class AgentEvent:
    type: str
    data: dict[str, object]

    def encode(self) -> str:
        payload = json.dumps(self.data, ensure_ascii=False, separators=(",", ":"))
        return f"event: {self.type}\ndata: {payload}\n\n"
