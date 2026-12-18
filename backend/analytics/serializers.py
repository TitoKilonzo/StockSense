from rest_framework import serializers


class KpiSerializer(serializers.Serializer):
    # Plain numbers (KSh amounts, counts, a percentage) because these exist to be drawn, not posted back.
    value = serializers.FloatField(allow_null=True)
    previous = serializers.FloatField(allow_null=True)
    change_pct = serializers.FloatField(allow_null=True)


class KpisSerializer(serializers.Serializer):
    revenue = KpiSerializer()
    orders = KpiSerializer()
    units = KpiSerializer()
    average_order_value = KpiSerializer()
    estimated_margin_pct = KpiSerializer()


class DailyPointSerializer(serializers.Serializer):
    date = serializers.DateField()
    revenue = serializers.DecimalField(max_digits=16, decimal_places=2)
    orders = serializers.IntegerField()
    units = serializers.IntegerField()
    revenue_avg7 = serializers.DecimalField(max_digits=16, decimal_places=2)


class ForecastPointSerializer(serializers.Serializer):
    date = serializers.DateField()
    revenue = serializers.DecimalField(max_digits=16, decimal_places=2)


class WeekdaySerializer(serializers.Serializer):
    weekday = serializers.IntegerField()
    label = serializers.CharField()
    average_revenue = serializers.DecimalField(max_digits=16, decimal_places=2)


class CategoryShareSerializer(serializers.Serializer):
    name = serializers.CharField()
    revenue = serializers.DecimalField(max_digits=16, decimal_places=2)
    units = serializers.IntegerField()
    share_pct = serializers.FloatField()


class TopProductSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    sku = serializers.CharField()
    name = serializers.CharField()
    category = serializers.CharField()
    revenue = serializers.DecimalField(max_digits=16, decimal_places=2)
    units = serializers.IntegerField()
    estimated_margin = serializers.DecimalField(max_digits=16, decimal_places=2)


class StockHealthRowSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    sku = serializers.CharField()
    name = serializers.CharField()
    stock_on_hand = serializers.IntegerField()
    lead_time_days = serializers.IntegerField()
    units_per_day = serializers.FloatField()
    days_of_cover = serializers.FloatField(allow_null=True)
    stock_value_at_cost = serializers.DecimalField(max_digits=16, decimal_places=2)
    status = serializers.CharField()


class InventoryCountsSerializer(serializers.Serializer):
    stockout_risk = serializers.IntegerField()
    healthy = serializers.IntegerField()
    overstock = serializers.IntegerField()
    no_recent_sales = serializers.IntegerField()


class InventoryHealthSerializer(serializers.Serializer):
    counts = InventoryCountsSerializer()
    at_risk = StockHealthRowSerializer(many=True)
    tied_up_cash = StockHealthRowSerializer(many=True)


class OverviewSerializer(serializers.Serializer):
    days = serializers.IntegerField()
    start = serializers.DateField()
    end = serializers.DateField()
    kpis = KpisSerializer()
    daily = DailyPointSerializer(many=True)
    forecast = ForecastPointSerializer(many=True)
    weekday = WeekdaySerializer(many=True)
    categories = CategoryShareSerializer(many=True)
    top_products = TopProductSerializer(many=True)
    abc = serializers.ListField(child=serializers.DictField())
    inventory = InventoryHealthSerializer()


class MyKpisSerializer(serializers.Serializer):
    spent = serializers.DecimalField(max_digits=16, decimal_places=2)
    previous_spent = serializers.DecimalField(max_digits=16, decimal_places=2)
    change_pct = serializers.FloatField(allow_null=True)
    orders = serializers.IntegerField()
    units = serializers.IntegerField()
    average_order = serializers.DecimalField(max_digits=16, decimal_places=2)
    open_orders = serializers.IntegerField()
    open_total = serializers.DecimalField(max_digits=16, decimal_places=2)
    cancelled_orders = serializers.IntegerField()


class MyMonthSerializer(serializers.Serializer):
    month = serializers.CharField()
    label = serializers.CharField()
    spent = serializers.DecimalField(max_digits=16, decimal_places=2)
    orders = serializers.IntegerField()


class MyStatusSerializer(serializers.Serializer):
    status = serializers.CharField()
    label = serializers.CharField()
    count = serializers.IntegerField()


class MyProductSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    name = serializers.CharField()
    units = serializers.IntegerField()
    spent = serializers.DecimalField(max_digits=16, decimal_places=2)


class MyCategorySerializer(serializers.Serializer):
    name = serializers.CharField()
    spent = serializers.DecimalField(max_digits=16, decimal_places=2)
    units = serializers.IntegerField()
    share_pct = serializers.FloatField()


class MyActivitySerializer(serializers.Serializer):
    kind = serializers.CharField()
    at = serializers.DateTimeField()
    order_id = serializers.IntegerField()
    reference = serializers.CharField()
    amount = serializers.DecimalField(max_digits=16, decimal_places=2)


class MyOverviewSerializer(serializers.Serializer):
    days = serializers.IntegerField()
    start = serializers.DateField()
    end = serializers.DateField()
    kpis = MyKpisSerializer()
    monthly = MyMonthSerializer(many=True)
    status = MyStatusSerializer(many=True)
    top_products = MyProductSerializer(many=True)
    categories = MyCategorySerializer(many=True)
    activity = MyActivitySerializer(many=True)
