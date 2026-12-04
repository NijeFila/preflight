<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ config('app.name', 'Laravel') }}</title>
    @vite(['resources/css/app.css', 'resources/js/app.js'])
</head>
<body class="min-h-screen bg-gray-50 text-gray-900">
    <main class="mx-auto max-w-2xl p-8">
        <h1 class="text-3xl font-semibold">{{ config('app.name', 'Laravel') }}</h1>
        <p class="mt-4">The application is running.</p>
    </main>
</body>
</html>
