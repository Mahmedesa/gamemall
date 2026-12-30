<?php

namespace App\Services;

use RuntimeException;

/**
 * Sends a plain text email through the mail account in server/.env (config/Mail.php).
 */
class Mailer
{
    private array $config;

    public function __construct()
    {
        $this->config = require dirname(__DIR__, 2) . '/config/Mail.php';
    }

    /** False until every setting is filled in: then nothing that needs email is offered. */
    public function ready(): bool
    {
        return !in_array(true, array_map(fn ($value) => empty($value), $this->config), true)
            && filter_var($this->config['from'], FILTER_VALIDATE_EMAIL) !== false
            && ($this->isLocal() || str_starts_with($this->config['app_url'], 'https://'));
    }

    /** The website's own address; never taken from the request, where anyone can write anything. */
    public function appUrl(): string
    {
        return $this->config['app_url'];
    }

    public function send(string $to, string $subject, string $text): void
    {
        // no line breaks: they could add headers or commands
        if (!filter_var($to, FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n<>]/', $to)) {
            throw new RuntimeException('Not a usable email address');
        }

        ['host' => $host, 'port' => $port, 'from' => $from] = $this->config;
        $smtp = @stream_socket_client(($port === 465 ? 'ssl' : 'tcp') . "://$host:$port", $code, $error, 10);
        if ($smtp === false) {
            throw new RuntimeException("Mail server not reached: $error");
        }
        stream_set_timeout($smtp, 15);

        try {
            $this->expect($smtp, 220);
            $this->say($smtp, 'EHLO xcity', 250);
            if ($port !== 465 && !$this->isLocal()) {
                $this->say($smtp, 'STARTTLS', 220);
                if (!stream_socket_enable_crypto($smtp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                    throw new RuntimeException('Mail server: no safe connection');
                }
                $this->say($smtp, 'EHLO xcity', 250);
            }
            $this->say($smtp, 'AUTH LOGIN', 334);
            $this->say($smtp, base64_encode($this->config['user']), 334);
            $this->say($smtp, base64_encode($this->config['password']), 235);
            $this->say($smtp, "MAIL FROM:<$from>", 250);
            $this->say($smtp, "RCPT TO:<$to>", 250);
            $this->say($smtp, 'DATA', 354);
            $this->say($smtp, implode("\r\n", [
                'Date: ' . date('r'),
                "From: XCity Mall <$from>",
                "To: <$to>",
                'Subject: =?UTF-8?B?' . base64_encode($subject) . '?=',
                'Message-ID: <' . bin2hex(random_bytes(16)) . '@' . substr(strrchr($from, '@'), 1) . '>',
                'MIME-Version: 1.0',
                'Content-Type: text/plain; charset=UTF-8',
                'Content-Transfer-Encoding: base64',
                '',
                chunk_split(base64_encode($text)) . '.',
            ]), 250);
            fwrite($smtp, "QUIT\r\n");
        } finally {
            fclose($smtp);
        }
    }

    /** Only for tests on this computer: such a mail server has no certificate. */
    private function isLocal(): bool
    {
        return $this->config['host'] === '127.0.0.1';
    }

    /** @param resource $smtp */
    private function say($smtp, string $line, int $answer): void
    {
        fwrite($smtp, $line . "\r\n");
        $this->expect($smtp, $answer);
    }

    /** @param resource $smtp */
    private function expect($smtp, int $answer): void
    {
        do {
            $line = fgets($smtp, 1000);
        } while ($line !== false && ($line[3] ?? '') === '-');

        if ($line === false || (int) $line !== $answer) {
            // only the number: the text may repeat the address
            throw new RuntimeException("Mail server answered " . (int) $line . ", expected $answer");
        }
    }
}
