from types import SimpleNamespace
from unittest import mock

from django.test import override_settings

from assistant import providers, tools
from assistant.providers import AnthropicProvider
from orders.models import Order, OrderItem

from .base import API, BaseAPITestCase

URL = f"{API}/assistant/chat/"


def ask(client, text, history=()):
    return client.post(URL, {"messages": [*history, {"role": "user", "content": text}]}, format="json")


class FakeClient:
    """Stands in for anthropic.Anthropic: first asks for a tool, then answers."""

    def __init__(self, tool_name, tool_input):
        self.calls = []
        self.messages = self
        self._plan = [
            SimpleNamespace(stop_reason="tool_use", content=[SimpleNamespace(type="tool_use", id="t1", name=tool_name, input=tool_input)]),
            SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="text", text="Done.")]),
        ]

    def create(self, **kwargs):
        self.calls.append(kwargs)
        return self._plan[len(self.calls) - 1]


class ChatEndpointTests(BaseAPITestCase):
    def test_anonymous_can_search_public_catalogue(self):
        self.make_product("RICE-2", stock=20, price="250.00", name="Pishori Rice 2kg")
        res = ask(self.client, "Do you have rice?")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["name"], "Ghala")
        self.assertIn("Pishori Rice 2kg", res.data["reply"])
        self.assertNotIn("20", res.data["reply"].replace("250", ""))  # exact stock is never shown

    def test_validation(self):
        self.assertEqual(self.client.post(URL, {"messages": []}, format="json").status_code, 400)
        self.assertEqual(ask(self.client, "x" * 501).status_code, 400)
        res = self.client.post(URL, {"messages": [{"role": "assistant", "content": "hi"}]}, format="json")
        self.assertEqual(res.status_code, 400)
        many = [{"role": "user", "content": "a"}] * 11
        self.assertEqual(self.client.post(URL, {"messages": many}, format="json").status_code, 400)

    def test_customer_sees_only_own_orders(self):
        other = self.make_user("customer", "2")
        p = self.make_product("A-1")
        for owner in (self.customer, other):
            o = Order.objects.create(customer=owner, total="100.00")
            OrderItem.objects.create(order=o, product=p, quantity=1, unit_price="100.00")
        mine = Order.objects.get(customer=self.customer)
        theirs = Order.objects.get(customer=other)
        self.assertIn(mine.reference, ask(self.act_as(self.customer), "show my orders").data["reply"])
        self.assertNotIn(theirs.reference, ask(self.client, "my orders").data["reply"])
        self.assertEqual(tools.order_status(self.customer, theirs.reference)["error"], "No order with that reference on your account.")

    def test_anonymous_asked_about_orders_is_told_to_sign_in(self):
        self.assertIn("Sign in", ask(self.client, "where is my order").data["reply"])

    def test_team_tools_hidden_from_customers(self):
        self.assertNotIn("low_stock", tools.allowed(self.customer))
        self.assertNotIn("sales_summary", tools.allowed(self.staff))
        self.assertIn("sales_summary", tools.allowed(self.manager))
        self.assertEqual(tools.run_tool(self.customer, "low_stock", {})["error"], "That information isn't available to this account.")

    def test_staff_gets_low_stock(self):
        self.make_product("LOW-1", stock=2, reorder_level=5, name="Sugar 1kg")
        res = ask(self.act_as(self.staff), "what is low stock?")
        self.assertIn("Sugar 1kg", res.data["reply"])

    def test_customer_cannot_use_low_stock_via_chat(self):
        self.make_product("LOW-1", stock=2, reorder_level=5, name="Sugar 1kg")
        res = ask(self.act_as(self.customer), "low stock please")
        self.assertNotIn("2 left", res.data["reply"])

    def test_provider_failure_returns_503_without_details(self):
        with mock.patch.object(providers, "get_provider", side_effect=RuntimeError("secret detail")):
            res = ask(self.client, "hi")
        self.assertEqual(res.status_code, 503)
        self.assertNotIn("secret", str(res.data))

    @override_settings(ASSISTANT_NAME="Mizani")
    def test_name_is_configurable(self):
        self.assertEqual(ask(self.client, "maize").data["name"], "Mizani")

    def test_throttled(self):
        from django.core.cache import cache

        with mock.patch("rest_framework.throttling.ScopedRateThrottle.THROTTLE_RATES", {"assistant": "2/min", "anon": "1000/min", "user": "1000/min"}):
            cache.clear()
            codes = [ask(self.client, "rice").status_code for _ in range(4)]
        self.assertIn(429, codes)


class AnthropicProviderTests(BaseAPITestCase):
    def test_tool_loop_runs_tool_as_requesting_user_and_returns_text(self):
        self.make_product("S-1", name="Salt")
        fake = FakeClient("search_products", {"query": "salt"})
        out = AnthropicProvider(client=fake).reply(None, [{"role": "user", "content": "salt?"}])
        self.assertEqual(out, "Done.")
        second = fake.calls[1]["messages"][-1]["content"][0]
        self.assertEqual(second["type"], "tool_result")
        self.assertIn("Salt", second["content"])
        self.assertNotIn("low_stock", [t["name"] for t in fake.calls[0]["tools"]])

    def test_model_cannot_call_a_tool_the_user_lacks(self):
        fake = FakeClient("sales_summary", {"days": 30})
        AnthropicProvider(client=fake).reply(self.customer, [{"role": "user", "content": "revenue?"}])
        self.assertIn("isn't available", fake.calls[1]["messages"][-1]["content"][0]["content"])

    def test_bad_tool_arguments_do_not_crash(self):
        self.assertIn("error", tools.run_tool(self.manager, "sales_summary", {"days": "abc"}))
        self.assertEqual(tools.run_tool(self.manager, "sales_summary", "nope")["days"], 30)  # non-dict args are ignored
