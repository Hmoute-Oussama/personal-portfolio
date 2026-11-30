from collections.abc import Awaitable, Callable

from agent_framework import FunctionInvocationContext, FunctionMiddleware, MiddlewareFailure


class ToolAuthorizationMiddleware(FunctionMiddleware):
    def __init__(self, allowed_tool_names: frozenset[str], max_tool_calls: int) -> None:
        self._allowed_tool_names = allowed_tool_names
        self._max_tool_calls = max_tool_calls
        self._tool_calls = 0

    async def process(
        self,
        context: FunctionInvocationContext,
        call_next: Callable[[], Awaitable[None]],
    ) -> None:
        name = context.function.name
        if name not in self._allowed_tool_names:
            raise MiddlewareFailure(f"Tool is not allowed: {name}")
        if self._tool_calls >= self._max_tool_calls:
            raise MiddlewareFailure("Tool invocation limit reached.")
        self._tool_calls += 1
        await call_next()
