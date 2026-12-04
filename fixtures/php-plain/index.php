<?php
require __DIR__ . '/includes/db.php';
include __DIR__ . '/includes/header.php';

$stmt = $pdo->query('SELECT id, name, price FROM products ORDER BY name LIMIT 20');
$products = $stmt->fetchAll();
?>
<main>
    <h1>Fresh from the roastery</h1>
    <ul class="products">
        <?php foreach ($products as $product): ?>
            <li><?= htmlspecialchars($product['name']) ?> - <?= number_format((float) $product['price'], 2) ?> EUR</li>
        <?php endforeach; ?>
    </ul>
</main>
</body>
</html>
