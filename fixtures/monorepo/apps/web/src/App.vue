<script setup lang="ts">
import { AcmeButton } from '@acme/ui'
</script>

<template>
  <header>
    <strong>Acme Platform</strong>
    <nav>
      <RouterLink to="/">Home</RouterLink>
      <RouterLink to="/about">About</RouterLink>
    </nav>
    <AcmeButton label="Sign in" />
  </header>
  <main>
    <RouterView />
  </main>
</template>
