<script setup lang="ts">
const { data } = await useFetch('/api/hello', { query: { name: 'visitor' } })
</script>

<template>
  <main>
    <h1>Welcome</h1>
    <p>{{ data?.message }}</p>
  </main>
</template>
