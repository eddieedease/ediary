<?php
declare(strict_types=1);

namespace Ediary\Controllers;

use Ediary\Database;
use Ediary\Request;
use Ediary\Response;
use Ediary\Validate;

/**
 * Data for the timeline: per-day values, bucketed series (day/week/month),
 * per-item statistics compared with the previous period, streaks and
 * correlations between items ("sleep and energy move together").
 */
final class TimelineController
{
    public static function show(Request $req): never
    {
        $uid = (int) $req->user['id'];
        $to = Validate::date((string) $req->query('to', date('Y-m-d')));
        $from = Validate::date((string) $req->query('from', date('Y-m-d', strtotime("$to -29 days"))));
        if ($from > $to) {
            [$from, $to] = [$to, $from];
        }
        $days = (int) ((strtotime($to) - strtotime($from)) / 86400) + 1;
        $bucket = (string) $req->query('bucket', $days > 180 ? 'month' : ($days > 62 ? 'week' : 'day'));
        if (!in_array($bucket, ['day', 'week', 'month'], true)) {
            $bucket = 'day';
        }

        $current = self::dayData($uid, $from, $to);
        $prevTo = date('Y-m-d', strtotime("$from -1 day"));
        $prevFrom = date('Y-m-d', strtotime("$prevTo -" . ($days - 1) . ' days'));
        $previous = self::dayData($uid, $prevFrom, $prevTo);

        $types = array_map(
            [ItemTypeController::class, 'format'],
            Database::all('SELECT * FROM item_types ORDER BY sort_order, id')
        );

        Response::json([
            'from'     => $from,
            'to'       => $to,
            'bucket'   => $bucket,
            'days'     => array_values($current),
            'series'   => self::bucketize($current, $bucket),
            'stats'    => (object) self::stats($current, $previous, $types),
            'insights' => self::correlations($current, $types),
            'summary'  => self::summary($uid, $current),
        ]);
    }

    /** @return array<string, array> date => {date, values, words, images} */
    private static function dayData(int $uid, string $from, string $to): array
    {
        $rows = Database::all(
            'SELECT e.id, e.entry_date, e.body,
                    (SELECT COUNT(*) FROM entry_images i WHERE i.entry_id = e.id) AS images
               FROM entries e
              WHERE e.user_id = ? AND e.entry_date BETWEEN ? AND ?
           ORDER BY e.entry_date',
            [$uid, $from, $to]
        );
        $values = EntryController::valuesFor(array_column($rows, 'id'));
        $out = [];
        foreach ($rows as $r) {
            $out[$r['entry_date']] = [
                'date'    => $r['entry_date'],
                'values'  => (object) ($values[$r['id']] ?? []),
                'words'   => EntryController::wordCount($r['body']),
                'images'  => (int) $r['images'],
                'excerpt' => EntryController::excerpt($r['body'], 140),
            ];
        }
        return $out;
    }

    private static function bucketize(array $days, string $bucket): array
    {
        $groups = [];
        foreach ($days as $date => $d) {
            $key = match ($bucket) {
                'week'  => date('Y-m-d', strtotime($date . ' -' . (date('N', strtotime($date)) - 1) . ' days')),
                'month' => substr($date, 0, 7) . '-01',
                default => $date,
            };
            $groups[$key]['entries'] = ($groups[$key]['entries'] ?? 0) + 1;
            foreach ((array) $d['values'] as $typeId => $v) {
                $groups[$key]['sum'][$typeId] = ($groups[$key]['sum'][$typeId] ?? 0) + $v;
                $groups[$key]['n'][$typeId] = ($groups[$key]['n'][$typeId] ?? 0) + 1;
            }
        }
        ksort($groups);
        $out = [];
        foreach ($groups as $date => $g) {
            $vals = [];
            foreach ($g['sum'] ?? [] as $typeId => $sum) {
                $vals[$typeId] = round($sum / $g['n'][$typeId], 2);
            }
            $out[] = ['date' => $date, 'entries' => $g['entries'], 'values' => (object) $vals];
        }
        return $out;
    }

    private static function stats(array $current, array $previous, array $types): array
    {
        $out = [];
        foreach ($types as $t) {
            $id = $t['id'];
            $xs = [];
            $ys = [];
            foreach ($current as $date => $d) {
                $vals = (array) $d['values'];
                if (isset($vals[$id])) {
                    $xs[] = strtotime($date) / 86400;
                    $ys[] = $vals[$id];
                }
            }
            if (!$ys) {
                continue;
            }
            $prev = [];
            foreach ($previous as $d) {
                $vals = (array) $d['values'];
                if (isset($vals[$id])) {
                    $prev[] = $vals[$id];
                }
            }
            $avg = array_sum($ys) / count($ys);
            $prevAvg = $prev ? array_sum($prev) / count($prev) : null;
            $out[$id] = [
                'count'    => count($ys),
                'avg'      => round($avg, 2),
                'min'      => min($ys),
                'max'      => max($ys),
                'prev_avg' => $prevAvg !== null ? round($prevAvg, 2) : null,
                'change'   => $prevAvg !== null ? round($avg - $prevAvg, 2) : null,
                // Linear regression slope, expressed as change per 7 days.
                'trend'    => count($ys) >= 3 ? round(self::slope($xs, $ys) * 7, 2) : null,
                'last'     => end($ys),
            ];
        }
        return $out;
    }

    private static function correlations(array $current, array $types): array
    {
        $numeric = array_values(array_filter($types, fn ($t) => $t['is_active']));
        $insights = [];
        for ($i = 0; $i < count($numeric); $i++) {
            for ($j = $i + 1; $j < count($numeric); $j++) {
                $a = $numeric[$i]['id'];
                $b = $numeric[$j]['id'];
                $xs = [];
                $ys = [];
                foreach ($current as $d) {
                    $vals = (array) $d['values'];
                    if (isset($vals[$a], $vals[$b])) {
                        $xs[] = $vals[$a];
                        $ys[] = $vals[$b];
                    }
                }
                if (count($xs) < 7) {
                    continue;
                }
                $r = self::pearson($xs, $ys);
                if ($r !== null && abs($r) >= 0.4) {
                    $insights[] = ['a' => $a, 'b' => $b, 'r' => round($r, 2), 'n' => count($xs)];
                }
            }
        }
        usort($insights, fn ($x, $y) => abs($y['r']) <=> abs($x['r']));
        return array_slice($insights, 0, 4);
    }

    private static function summary(int $uid, array $current): array
    {
        $dates = array_map(
            fn ($r) => $r['entry_date'],
            Database::all('SELECT entry_date FROM entries WHERE user_id = ? ORDER BY entry_date DESC', [$uid])
        );
        // Current streak counts back from today (or yesterday, so it doesn't reset before you write).
        $streak = 0;
        $set = array_flip($dates);
        $cursor = isset($set[date('Y-m-d')]) ? time() : strtotime('-1 day');
        while (isset($set[date('Y-m-d', $cursor)])) {
            $streak++;
            $cursor = strtotime('-1 day', $cursor);
        }
        $longest = 0;
        $run = 0;
        $prev = null;
        foreach (array_reverse($dates) as $d) {
            $run = ($prev !== null && strtotime("$prev +1 day") === strtotime($d)) ? $run + 1 : 1;
            $longest = max($longest, $run);
            $prev = $d;
        }
        return [
            'entries_in_range' => count($current),
            'words_in_range'   => array_sum(array_column($current, 'words')),
            'images_in_range'  => array_sum(array_column($current, 'images')),
            'total_entries'    => count($dates),
            'current_streak'   => $streak,
            'longest_streak'   => $longest,
            'first_entry'      => $dates ? end($dates) : null,
        ];
    }

    private static function slope(array $xs, array $ys): float
    {
        $n = count($xs);
        $mx = array_sum($xs) / $n;
        $my = array_sum($ys) / $n;
        $num = 0.0;
        $den = 0.0;
        for ($i = 0; $i < $n; $i++) {
            $num += ($xs[$i] - $mx) * ($ys[$i] - $my);
            $den += ($xs[$i] - $mx) ** 2;
        }
        return $den == 0.0 ? 0.0 : $num / $den;
    }

    private static function pearson(array $xs, array $ys): ?float
    {
        $n = count($xs);
        $mx = array_sum($xs) / $n;
        $my = array_sum($ys) / $n;
        $num = $dx = $dy = 0.0;
        for ($i = 0; $i < $n; $i++) {
            $num += ($xs[$i] - $mx) * ($ys[$i] - $my);
            $dx += ($xs[$i] - $mx) ** 2;
            $dy += ($ys[$i] - $my) ** 2;
        }
        return ($dx == 0.0 || $dy == 0.0) ? null : $num / sqrt($dx * $dy);
    }
}
