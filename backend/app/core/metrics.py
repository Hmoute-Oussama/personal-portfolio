from prometheus_client import Counter, Gauge, Histogram

HTTP_REQUESTS = Counter(
    "portfolio_http_requests_total",
    "HTTP requests handled by the agent service.",
    ["method", "route", "status"],
)
HTTP_REQUEST_DURATION = Histogram(
    "portfolio_http_request_duration_seconds",
    "Time until the HTTP response started.",
    ["method", "route"],
)
ACTIVE_AGENT_STREAMS = Gauge(
    "portfolio_active_agent_streams",
    "Agent streams currently holding an execution slot.",
)


def observe_http_request(method: str, route: str, status_code: int, duration: float) -> None:
    HTTP_REQUESTS.labels(method=method, route=route, status=str(status_code)).inc()
    HTTP_REQUEST_DURATION.labels(method=method, route=route).observe(duration)
