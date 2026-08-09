SELECT
  date_trunc('day', event_timestamp) AS day,
  COUNT(*) AS records
FROM finance.revenue_daily
WHERE event_timestamp >= CURRENT_DATE - INTERVAL '30 days'
GROUP BY 1
ORDER BY 1 DESC;
