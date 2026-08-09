import type { ContextAsset } from "@/lib/types";

export const SAMPLE_ASSETS: ContextAsset[] = [
  // ────────────────────────────────────────────────────────────────────────────
  // Fiction retail (10 tables)
  // ────────────────────────────────────────────────────────────────────────────
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.customers,PROD)",
    name: "fiction_retail.customers",
    type: "dataset",
    score: 98,
    description:
      "Customer master table with profile, contact, geography, and segment attributes.",
    owners: ["customer_team"],
    tags: ["pii", "reference_data", "customer"],
    domain: "commerce",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.orders,PROD)",
    name: "fiction_retail.orders",
    type: "dataset",
    score: 97,
    description:
      "Order header facts: order date, status, total amount, payment method, and promo usage.",
    owners: ["commerce_team"],
    tags: ["transactional", "financial", "orders"],
    domain: "commerce",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.order_items,PROD)",
    name: "fiction_retail.order_items",
    type: "dataset",
    score: 96,
    description:
      "Order line items connecting orders to products with quantity, unit price, and discount.",
    owners: ["commerce_team"],
    tags: ["transactional", "line_items"],
    domain: "commerce",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.products,PROD)",
    name: "fiction_retail.products",
    type: "dataset",
    score: 95,
    description:
      "Product catalog with category, brand, list price, and supplier mapping.",
    owners: ["catalog_team"],
    tags: ["reference_data", "catalog"],
    domain: "commerce",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.suppliers,PROD)",
    name: "fiction_retail.suppliers",
    type: "dataset",
    score: 94,
    description:
      "Supplier registry with country, contract start date, and status.",
    owners: ["catalog_team"],
    tags: ["reference_data", "suppliers"],
    domain: "supply-chain",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.inventory,PROD)",
    name: "fiction_retail.inventory",
    type: "dataset",
    score: 93,
    description:
      "Warehouse-level inventory with stock on hand, reserved quantity, and reorder thresholds.",
    owners: ["logistics_team"],
    tags: ["operational", "inventory"],
    domain: "supply-chain",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.warehouses,PROD)",
    name: "fiction_retail.warehouses",
    type: "dataset",
    score: 92,
    description:
      "Warehouse dimension table with capacity and location attributes.",
    owners: ["logistics_team"],
    tags: ["reference_data", "logistics"],
    domain: "supply-chain",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.shipments,PROD)",
    name: "fiction_retail.shipments",
    type: "dataset",
    score: 91,
    description:
      "Shipment tracking with carrier, tracking number, shipped/delivered dates, and status.",
    owners: ["logistics_team"],
    tags: ["transactional", "logistics", "shipment_state"],
    domain: "supply-chain",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.returns,PROD)",
    name: "fiction_retail.returns",
    type: "dataset",
    score: 90,
    description: "Returns facts with refund amounts and return reason codes.",
    owners: ["finance_team"],
    tags: ["financial", "returns"],
    domain: "commerce",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,fiction_retail.promotions,PROD)",
    name: "fiction_retail.promotions",
    type: "dataset",
    score: 89,
    description:
      "Promotion definitions with code, discount, validity window, and status.",
    owners: ["marketing_team"],
    tags: ["reference_data", "promotions"],
    domain: "marketing",
  },

  // ────────────────────────────────────────────────────────────────────────────
  // NYC taxi (clean + pipeline variant)
  // ────────────────────────────────────────────────────────────────────────────
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,nyc_taxi.raw_trips,PROD)",
    name: "nyc_taxi.raw_trips",
    type: "dataset",
    score: 88,
    description:
      "Raw NYC taxi trip records including pickup/dropoff times, fares, and trip distance.",
    owners: ["data_platform_team"],
    tags: ["time_series", "pii", "pipeline_stage", "daily_refresh"],
    domain: "mobility",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,nyc_taxi.staging_trips,PROD)",
    name: "nyc_taxi.staging_trips",
    type: "dataset",
    score: 87,
    description:
      "Cleaned taxi trips with standardized date fields and calculated trip durations.",
    owners: ["data_platform_team"],
    tags: ["time_series", "pipeline_stage", "daily_refresh"],
    domain: "mobility",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,nyc_taxi.mart_daily_summary,PROD)",
    name: "nyc_taxi.mart_daily_summary",
    type: "dataset",
    score: 86,
    description:
      "Daily taxi KPI mart: trip counts, total revenue, average fare, and distance metrics.",
    owners: ["data_platform_team"],
    tags: ["pipeline_stage", "daily_refresh", "kpi"],
    domain: "analytics",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,nyc_taxi_pipeline.raw_trips,PROD)",
    name: "nyc_taxi_pipeline.raw_trips",
    type: "dataset",
    score: 85,
    description:
      "Pipeline variant raw trips used for staleness/freshness detection exercises.",
    owners: ["data_platform_team"],
    tags: ["pipeline_stage", "freshness_sla", "monitoring"],
    domain: "mobility",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,nyc_taxi_pipeline.staging_trips,PROD)",
    name: "nyc_taxi_pipeline.staging_trips",
    type: "dataset",
    score: 84,
    description:
      "Stale staging layer variant that intentionally lags raw by ~3 days.",
    owners: ["data_platform_team"],
    tags: ["pipeline_stage", "freshness_sla", "staleness"],
    domain: "mobility",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,nyc_taxi_pipeline.mart_daily_summary,PROD)",
    name: "nyc_taxi_pipeline.mart_daily_summary",
    type: "dataset",
    score: 83,
    description:
      "Stale mart variant with delayed summaries and planted empty-load behavior.",
    owners: ["data_platform_team"],
    tags: ["pipeline_stage", "empty_load", "staleness"],
    domain: "analytics",
  },

  // ────────────────────────────────────────────────────────────────────────────
  // Healthcare forking pipeline
  // ────────────────────────────────────────────────────────────────────────────
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,healthcare.raw_patients,PROD)",
    name: "healthcare.raw_patients",
    type: "dataset",
    score: 82,
    description:
      "Raw patient records with planted quality issues (negative billing, invalid ages, null names).",
    owners: ["clinical_team"],
    tags: ["pii", "quality_monitored", "pipeline_stage"],
    domain: "healthcare",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,healthcare.staging_patients,PROD)",
    name: "healthcare.staging_patients",
    type: "dataset",
    score: 81,
    description:
      "Standardized healthcare staging table feeding both billing and demographics marts.",
    owners: ["clinical_team"],
    tags: ["pii", "pipeline_stage", "staging"],
    domain: "healthcare",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,healthcare.mart_billing,PROD)",
    name: "healthcare.mart_billing",
    type: "dataset",
    score: 80,
    description:
      "Billing mart for financial reporting including billed amounts and length-of-stay calculations.",
    owners: ["finance_team"],
    tags: ["critical", "financial", "pipeline_stage"],
    domain: "healthcare",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:sqlite,healthcare.mart_demographics,PROD)",
    name: "healthcare.mart_demographics",
    type: "dataset",
    score: 79,
    description:
      "Demographics mart for clinical and research segmentation analyses.",
    owners: ["research_team"],
    tags: ["internal", "pii", "pipeline_stage"],
    domain: "healthcare",
  },

  // Keep prior explicit examples for compatibility with existing demos/tests.
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:snowflake,finance.revenue_daily,PROD)",
    name: "finance.revenue_daily",
    type: "dataset",
    score: 98,
    description:
      "Certified daily revenue table used for finance reporting and executive dashboards.",
    owners: ["finance-analytics"],
    tags: ["certified", "finance", "pii-reviewed"],
    domain: "finance",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:snowflake,warehouse.orders_curated,PROD)",
    name: "warehouse.orders_curated",
    type: "dataset",
    score: 91,
    description:
      "Curated order facts with cleaned status codes and standardized timestamps.",
    owners: ["data-platform"],
    tags: ["curated", "orders"],
    domain: "commerce",
  },
  {
    urn: "urn:li:dataset:(urn:li:dataPlatform:snowflake,warehouse.customer_profile,PROD)",
    name: "warehouse.customer_profile",
    type: "dataset",
    score: 87,
    description:
      "Customer profile dataset with identity and segmentation fields.",
    owners: ["analytics-engineering"],
    tags: ["customer", "sensitive"],
    domain: "crm",
  },
];

export const SAMPLE_LINEAGE: Record<string, string[]> = {
  "fiction_retail.customers": [
    "fiction_retail.customers",
    "fiction_retail.orders",
    "fiction_retail.order_items",
    "analytics.customer_ltv_report",
  ],
  "fiction_retail.products": [
    "fiction_retail.suppliers",
    "fiction_retail.products",
    "fiction_retail.order_items",
    "analytics.product_margin_report",
  ],
  "fiction_retail.orders": [
    "fiction_retail.customers",
    "fiction_retail.orders",
    "fiction_retail.shipments",
    "analytics.order_fulfillment_dashboard",
  ],
  "healthcare.raw_patients": [
    "healthcare.raw_patients",
    "healthcare.staging_patients",
    "healthcare.mart_billing",
    "analytics.billing_quality_monitor",
  ],
  "healthcare.staging_patients": [
    "healthcare.raw_patients",
    "healthcare.staging_patients",
    "healthcare.mart_demographics",
    "analytics.demographics_quality_monitor",
  ],
  "nyc_taxi.raw_trips": [
    "nyc_taxi.raw_trips",
    "nyc_taxi.staging_trips",
    "nyc_taxi.mart_daily_summary",
    "analytics.taxi_ops_dashboard",
  ],
  "nyc_taxi_pipeline.staging_trips": [
    "nyc_taxi_pipeline.raw_trips",
    "nyc_taxi_pipeline.staging_trips",
    "nyc_taxi_pipeline.mart_daily_summary",
    "analytics.pipeline_freshness_alerts",
  ],
  "finance.revenue_daily": [
    "raw.payments_events",
    "staging.orders_enriched",
    "finance.revenue_daily",
    "executive.kpi_dashboard",
  ],
  "warehouse.orders_curated": [
    "raw.orders",
    "staging.orders_clean",
    "warehouse.orders_curated",
    "analytics.order_health_report",
  ],
};
