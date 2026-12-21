<?php

namespace App\Http\Requests;

/** Indonesian validation messages shown on the customer account form. */
final class CustomerAccountMessages
{
    /** @return array<string, string> */
    public static function all(): array
    {
        return [
            'name.required' => 'Nama wajib diisi.',
            'username.required' => 'Username wajib diisi.',
            'username.unique' => 'Username sudah dipakai akun lain.',
            'username.regex' => 'Username hanya boleh huruf, angka, titik, strip, dan garis bawah (tanpa spasi).',
            'username.max' => 'Username maksimal 50 karakter.',
            'email.email' => 'Format email tidak valid.',
            'email.unique' => 'Email sudah dipakai akun lain.',
            'customerName.required' => 'Pilih customer.',
            'password.required' => 'Password wajib diisi.',
            'password.min' => 'Password minimal 8 karakter.',
        ];
    }
}
