-- Every row is one pair of decisions. Both groups have 48 trials per row.
-- Keep equal choices in the denominator. pp is a percentage point difference.
SELECT
    COUNT(*) AS pairs,
    SUM(choice_a <> choice_b) AS changed,
    SUM(per_condition) AS trials_per_group,
    SUM(aligned_wins) AS matched_wins,
    SUM(exchanged_wins) AS swapped_wins,
    ROUND(100.0 * SUM(aligned_wins) / SUM(per_condition), 4) AS matched_pct,
    ROUND(100.0 * SUM(exchanged_wins) / SUM(per_condition), 4) AS swapped_pct,
    ROUND(100.0 * SUM(aligned_wins - exchanged_wins) / SUM(per_condition), 4) AS difference_pp
FROM pairs;
