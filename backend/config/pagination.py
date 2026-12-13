from rest_framework.pagination import PageNumberPagination


class StandardPagination(PageNumberPagination):
    """Every list endpoint is paginated: 20 per page by default, up to 100 on request."""

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100
