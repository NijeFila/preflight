<script lang="ts">
  let count = $state(0);
</script>

<svelte:head>
  <title>Cafe Menu Board</title>
</svelte:head>

<h1>Cafe Menu Board</h1>
<p>Today's special: roasted pumpkin soup.</p>
<button onclick={() => count++}>Orders today: {count}</button>
