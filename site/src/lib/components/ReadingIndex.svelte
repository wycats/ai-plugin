<script lang="ts">
  import type { IndexGroup } from '../../../compiler/types.ts';
  let { groups, current, withIds = true }: { groups: IndexGroup[]; current: string; withIds?: boolean } = $props();
</script>

{#each groups as group}
  {@const id = withIds ? group.id : undefined}
  <section class="index-group" aria-labelledby={id}>
    <h4 {id}>{group.heading}</h4>
    {#if group.about}<p class="part-introduction">{group.about}</p>{/if}
    <ul>
      {#each group.entries as entry}
        <li>
          <p class="index-entry">
            <a href={entry.publicUrl} aria-current={current === entry.publicUrl ? 'page' : undefined}><span class="entry-title">{entry.title}</span></a>
            {#if entry.locators.length}
              <span class="index-locators"><span class="visually-hidden">in the text: </span>{#each entry.locators as link, i}{i ? ' ' : ''}<a href={link.href} aria-label={link.ariaLabel} title={link.title}>{link.label}</a>{/each}</span>
            {/if}
          </p>
          {#if entry.gloss}<p class="index-gloss">{entry.gloss}</p>{/if}
          {#if entry.see.length}
            <p class="index-see"><em>see</em> {#each entry.see as link, i}{i ? ', ' : ''}<a href={link.href}>{link.label}</a>{/each}</p>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/each}
