<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateCustomerAccountRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->isController() ?? false;
    }

    protected function prepareForValidation(): void
    {
        $trimmed = [];
        foreach (['name', 'customerName'] as $key) {
            if (is_string($this->input($key))) {
                $trimmed[$key] = trim($this->input($key));
            }
        }
        if ($this->has('email')) {
            $email = $this->input('email');
            $trimmed['email'] = is_string($email) && trim($email) !== '' ? trim($email) : null;
        }
        $this->merge($trimmed);
    }

    public function rules(): array
    {
        $userId = $this->route('user')?->id;

        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'email' => ['sometimes', 'nullable', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($userId)],
            'customerName' => ['sometimes', 'required', 'string', 'max:255'],
            'isActive' => ['sometimes', 'boolean'],
        ];
    }

    public function messages(): array
    {
        return CustomerAccountMessages::all();
    }
}
