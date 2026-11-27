<?php
declare(strict_types=1);

namespace Ediary;

/**
 * Sends email without Composer: a small SMTP client (STARTTLS / SSL / plain, AUTH LOGIN)
 * with PHP's mail() as fallback when no SMTP host is configured.
 */
final class Mailer
{
    private const TIMEOUT = 15;

    /** @var resource|null */
    private $socket = null;

    public static function send(string $to, string $subject, string $text, string $html): void
    {
        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
            throw new \InvalidArgumentException('Invalid recipient');
        }
        $from = self::fromAddress();
        $fromName = self::clean((string) Config::get('mail_from_name', 'ediary'));

        $boundary = 'b_' . bin2hex(random_bytes(12));
        $domain = substr(strrchr($from, '@') ?: '@localhost', 1);
        $headers = [
            'Date'                      => date(DATE_RFC2822),
            'From'                      => self::encode($fromName) . " <$from>",
            'To'                        => "<$to>",
            'Subject'                   => self::encode($subject),
            'Message-ID'                => '<' . bin2hex(random_bytes(16)) . "@$domain>",
            'MIME-Version'              => '1.0',
            'Content-Type'              => "multipart/alternative; boundary=\"$boundary\"",
            'Auto-Submitted'            => 'auto-generated',
        ];
        $body = "--$boundary\r\n"
            . "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($text))
            . "--$boundary\r\n"
            . "Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($html))
            . "--$boundary--\r\n";

        if ((string) Config::get('smtp_host', '') !== '') {
            (new self())->smtp($from, $to, $headers, $body);
            return;
        }

        // mail() takes To and Subject separately.
        $extra = $headers;
        unset($extra['To'], $extra['Subject']);
        $headerLines = implode("\r\n", array_map(fn ($k, $v) => "$k: $v", array_keys($extra), $extra));
        if (!mail($to, $headers['Subject'], $body, $headerLines, '-f' . $from)) {
            throw new \RuntimeException('mail() failed');
        }
    }

    public static function fromAddress(): string
    {
        $from = trim((string) Config::get('mail_from', ''));
        if ($from === '' || !filter_var($from, FILTER_VALIDATE_EMAIL)) {
            $host = parse_url(Config::appUrl(), PHP_URL_HOST) ?: 'localhost';
            $from = 'noreply@' . preg_replace('/^www\./', '', $host);
        }
        return $from;
    }

    private function smtp(string $from, string $to, array $headers, string $body): void
    {
        $host = (string) Config::get('smtp_host');
        $port = (int) Config::get('smtp_port', 587);
        $secure = strtolower((string) Config::get('smtp_secure', 'tls'));

        $remote = ($secure === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port;
        $socket = @stream_socket_client($remote, $errno, $errstr, self::TIMEOUT);
        if (!$socket) {
            throw new \RuntimeException("SMTP connect to $host:$port failed: $errstr ($errno)");
        }
        $this->socket = $socket;
        stream_set_timeout($socket, self::TIMEOUT);

        try {
            $this->expect(220);
            $ehloHost = parse_url(Config::appUrl(), PHP_URL_HOST) ?: 'localhost';
            $this->command("EHLO $ehloHost", 250);

            if ($secure === 'tls') {
                $this->command('STARTTLS', 220);
                if (!stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) {
                    throw new \RuntimeException('SMTP STARTTLS failed');
                }
                $this->command("EHLO $ehloHost", 250);
            }

            $user = (string) Config::get('smtp_user', '');
            if ($user !== '') {
                $this->command('AUTH LOGIN', 334);
                $this->command(base64_encode($user), 334);
                $this->command(base64_encode((string) Config::get('smtp_pass', '')), 235, 'AUTH (password hidden)');
            }

            $this->command("MAIL FROM:<$from>", 250);
            $this->command("RCPT TO:<$to>", [250, 251]);
            $this->command('DATA', 354);

            $message = implode("\r\n", array_map(fn ($k, $v) => "$k: $v", array_keys($headers), $headers))
                . "\r\n\r\n" . $body;
            // Normalise line endings and dot-stuff lines that start with a period.
            $message = preg_replace("/(?<!\r)\n/", "\r\n", $message);
            $message = preg_replace('/^\./m', '..', $message);
            $this->write($message . "\r\n.\r\n");
            $this->expect(250);
            $this->command('QUIT', 221);
        } finally {
            fclose($socket);
            $this->socket = null;
        }
    }

    /** @param int|int[] $expected */
    private function command(string $line, int|array $expected, ?string $logAs = null): void
    {
        $this->write($line . "\r\n");
        $this->expect($expected, $logAs ?? $line);
    }

    private function write(string $data): void
    {
        if (fwrite($this->socket, $data) === false) {
            throw new \RuntimeException('SMTP write failed');
        }
    }

    /** @param int|int[] $expected */
    private function expect(int|array $expected, string $after = 'connect'): void
    {
        $response = '';
        while (($line = fgets($this->socket, 515)) !== false) {
            $response .= $line;
            if (strlen($line) < 4 || $line[3] === ' ') {
                break; // last line of a (multi-line) reply
            }
        }
        $code = (int) substr($response, 0, 3);
        if (!in_array($code, (array) $expected, true)) {
            if (str_starts_with($after, 'AUTH') || preg_match('/^[A-Za-z0-9+\/=]+$/', $after)) {
                $after = 'AUTH';
            }
            throw new \RuntimeException("SMTP error after '$after': " . trim($response ?: 'no response'));
        }
    }

    private static function encode(string $value): string
    {
        $value = self::clean($value);
        return preg_match('/[^\x20-\x7e]/', $value) ? '=?UTF-8?B?' . base64_encode($value) . '?=' : $value;
    }

    /** Prevents header injection. */
    private static function clean(string $value): string
    {
        return trim(str_replace(["\r", "\n"], ' ', $value));
    }
}
