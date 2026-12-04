<?php
include __DIR__ . '/includes/header.php';

$sent = false;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $name = trim($_POST['name'] ?? '');
    $email = filter_var($_POST['email'] ?? '', FILTER_VALIDATE_EMAIL);
    $message = trim($_POST['message'] ?? '');

    if ($name !== '' && $email && $message !== '') {
        $headers = 'From: web@example.com' . "\r\n" . 'Reply-To: ' . $email;
        $sent = mail('orders@example.com', 'Website contact from ' . $name, $message, $headers);
    }
}
?>
<main>
    <h1>Contact</h1>
    <?php if ($sent): ?>
        <p>Thanks, we will get back to you.</p>
    <?php else: ?>
        <form method="post" action="contact">
            <label>Name <input type="text" name="name" required></label>
            <label>Email <input type="email" name="email" required></label>
            <label>Message <textarea name="message" required></textarea></label>
            <button type="submit">Send</button>
        </form>
    <?php endif; ?>
</main>
</body>
</html>
