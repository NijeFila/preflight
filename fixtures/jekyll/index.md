---
layout: default
title: Home
---

# Bench Notes

Short posts about joinery, finishes and the occasional mistake.

<ul>
  {% for post in site.posts %}
    <li><a href="{{ post.url | relative_url }}">{{ post.title }}</a> - {{ post.date | date: "%Y-%m-%d" }}</li>
  {% endfor %}
</ul>
