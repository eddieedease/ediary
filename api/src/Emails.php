<?php
declare(strict_types=1);

namespace Ediary;

/** The emails ediary sends, in Dutch and English. */
final class Emails
{
    public static function verify(array $user, string $link, int $hours): void
    {
        $name = self::name($user);
        $t = $user['locale'] === 'en'
            ? [
                'subject' => 'Confirm your email address for ediary',
                'title'   => 'Welcome to ediary',
                'lines'   => ["Hi $name,", 'Thanks for signing up. Confirm your email address to activate your account and start writing.'],
                'button'  => 'Confirm email address',
                'note'    => "This link works once and expires in $hours hours. Didn't sign up? Then you can ignore this email; the account will be removed automatically.",
            ]
            : [
                'subject' => 'Bevestig je e-mailadres voor ediary',
                'title'   => 'Welkom bij ediary',
                'lines'   => ["Hoi $name,", 'Fijn dat je je hebt aangemeld. Bevestig je e-mailadres om je account te activeren en te beginnen met schrijven.'],
                'button'  => 'E-mailadres bevestigen',
                'note'    => "Deze link werkt één keer en verloopt over $hours uur. Heb je je niet aangemeld? Dan kun je deze mail negeren; het account wordt vanzelf verwijderd.",
            ];
        self::send($user['email'], $t, $link);
    }

    /** Sent when someone registers with an address that already has an account (no account enumeration). */
    public static function alreadyRegistered(array $user, string $loginLink): void
    {
        $name = self::name($user);
        $t = $user['locale'] === 'en'
            ? [
                'subject' => 'You already have an ediary account',
                'title'   => 'You already have an account',
                'lines'   => ["Hi $name,", 'Someone (probably you) tried to create a new ediary account with this email address. You already have one, with the username “' . $user['username'] . '”.'],
                'button'  => 'Log in',
                'note'    => "Wasn't you? Then you can ignore this email. Nothing has changed.",
            ]
            : [
                'subject' => 'Je hebt al een ediary-account',
                'title'   => 'Je hebt al een account',
                'lines'   => ["Hoi $name,", 'Iemand (waarschijnlijk jij) probeerde een nieuw ediary-account aan te maken met dit e-mailadres. Je hebt er al een, met de gebruikersnaam “' . $user['username'] . '”.'],
                'button'  => 'Inloggen',
                'note'    => 'Was jij dit niet? Dan kun je deze mail negeren. Er is niets veranderd.',
            ];
        self::send($user['email'], $t, $loginLink);
    }

    private static function name(array $user): string
    {
        return $user['display_name'] !== '' ? $user['display_name'] : $user['username'];
    }

    private static function send(string $to, array $t, string $link): void
    {
        $text = implode("\n\n", $t['lines']) . "\n\n" . $t['button'] . ":\n" . $link . "\n\n" . $t['note'] . "\n\n— ediary\n";

        $e = static fn (string $s): string => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
        $paragraphs = implode('', array_map(
            fn ($l) => '<p style="margin:0 0 14px">' . $e($l) . '</p>',
            $t['lines']
        ));
        $html = '<!doctype html><html><body style="margin:0;padding:32px 16px;background:#faf7f2;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c1917;font-size:15px;line-height:1.55">'
            . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">'
            . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e7e5e4;border-radius:16px">'
            . '<tr><td style="padding:32px">'
            . '<div style="font-family:Georgia,serif;font-size:22px;font-weight:600;margin:0 0 20px">e<span style="color:#4f46e5">diary</span></div>'
            . '<h1 style="font-family:Georgia,serif;font-size:20px;font-weight:600;margin:0 0 16px">' . $e($t['title']) . '</h1>'
            . $paragraphs
            . '<p style="margin:24px 0"><a href="' . $e($link) . '" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">' . $e($t['button']) . '</a></p>'
            . '<p style="margin:0 0 6px;font-size:12px;color:#78716c;word-break:break-all">' . $e($link) . '</p>'
            . '<p style="margin:18px 0 0;font-size:13px;color:#78716c">' . $e($t['note']) . '</p>'
            . '</td></tr></table></td></tr></table></body></html>';

        Mailer::send($to, $t['subject'], $text, $html);
    }
}
