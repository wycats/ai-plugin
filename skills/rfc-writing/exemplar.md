# RFC Exemplars

Read these passages right before drafting an RFC. They anchor the genre, pacing,
and authorial relationship we are aiming for: a tight problem-and-model note at
Stage 0, and a Rust/Ember-style public design essay + formal specification from
Stage 1 onward.

Use the target repository's own recent RFCs for **domain vocabulary, file
paths, and local conventions**. Use these exemplars for **voice, narrative
momentum, and craft**, especially in repos whose earlier RFCs were terse
outlines or bullet lists.

---

## Part 1: Stage 0 (RFC Flow): a tight problem-and-model note

A Stage 0 idea (`docs/rfcs/ideas/<slug>.md`) earns its keep by naming the real
snag, the conceptual split that unlocks a solution, and the questions that would
shape a Stage 1 proposal. It deliberately stops there instead of filling out a
full Stage 1 template prematurely.

```markdown
---
stage: idea
---

# Idea: Separate Repository Identity from Worktrees in the Live Hub

## The snag

Today `exo3 serve` locks itself to a single checkout directory and refuses any
other project on port 7473. The moment you adopt `rfc-flow` across two or three
repositories (or open a linked Git worktree for an in-flight branch), you either
juggle manual ports or hit a checkout conflict.

## The conceptual split

Three distinct things are currently conflated in the server:

- A **repository** (`owner/repo`) is the durable project identity that deserves
  one stable entry in a workspace switcher and one origin (`locald.exo.localhost`).
- A **worktree** is a live workstream inside that repository, discovered from
  `git worktree list --porcelain` rather than registered by hand.
- An **Exo state home** is an optional collaboration overlay. A repo without
  one still has a `docs/rfcs/` corpus worth viewing read-only.

Separating machine-local repository discovery (`~/.config/workspaces.toml`)
from tool-specific settings lets one global hub serve both Exo and RFC-only
repositories while other tools (like Workbench) share the same path map without
coupling to Exo's internals.

## Open questions for Stage 1

- Should plain loopback fallback (without `locald`) use query routing
  (`/?workspace=<slug>`) or path-prefix routing (`/w/<slug>/`)?
- How should `exo3 view` behave when invoked inside a repository that is not
  yet registered: auto-register by default, or require an explicit flag?
```

Notice what this Stage 0 note does *not* do: it does not invent fake `Drawbacks`
or speculative schema tables before anyone has agreed the problem is worth
investing in now. When `0→1` Vision Steering confirms the problem matters, the
Stage 0 note is **re-authored** into a full Stage 1 proposal in the register
below.

---

## Part 2: Stage 1+ (and external RFCs): excerpts from classic Rust and Ember RFCs

Every excerpt below is drawn from an accepted Rust or Ember RFC (with `[...]`
marking omitted interior paragraphs and markdown cross-links simplified to plain
text). Notice the shared register: collegial engineering prose addressing smart
peers who were not in the room, concrete examples before abstract rules, short
purposeful paragraphs, and almost zero bold-lead-in argument recaps.

### 1. Summary: immediate concrete payoff when there is a visible surface

When a proposal introduces a visible API, syntax, CLI, or config surface, a
short Before → After snippet or minimal example right in `Summary` lets the
reader grasp the change in seconds (designed to render cleanly on screen). When
the change is purely internal or architectural, keep `Summary` to one or two
crisp prose paragraphs.

From [**Rust RFC 2005 (Match Ergonomics)**](https://github.com/rust-lang/rfcs/blob/master/text/2005-match-ergonomics.md):

> Better ergonomics for pattern-matching on references.
>
> Currently, matching on references requires a bit of a dance using `ref` and
> `&` patterns:
>
> ```rust
> let x: &Option<_> = &Some(0);
>
> match x {
>     &Some(ref y) => { ... },
>     &None => { ... },
> }
>
> // or using `*`:
>
> match *x {
>     Some(ref x) => { ... },
>     None => { ... },
> }
> ```
>
> After this RFC, the above form still works, but now we also allow a simpler
> form:
>
> ```rust
> let x: &Option<_> = &Some(0);
>
> match x {
>     Some(y) => { ... }, // `y` is a reference to `0`
>     None => { ... },
> }
> ```
>
> This is accomplished through automatic dereferencing and the introduction of
> default binding modes.

And from [**Ember RFC 0410 (Tracked Properties)**](https://github.com/emberjs/rfcs/blob/master/text/0410-tracked-properties.md):

> Tracked properties introduce a simpler and more ergonomic system for tracking
> state change in Ember applications. By taking advantage of new JavaScript
> features, tracked properties allow Ember to reduce its API surface area while
> producing code that is both more intuitive and less error-prone.
>
> This simple example shows a `Person` class with three tracked properties:
>
> ```js
> export default class Person {
>   @tracked firstName = 'Chad';
>   @tracked lastName = 'Hietala';
>
>   get fullName() {
>     return `${this.firstName} ${this.lastName}`;
>   }
> }
> ```

### 2. Terminology: inline by default, upfront only when existing words collide

Define new concepts inline where the reader first needs them, as in
[**Ember RFC 0213 (Custom Components)**](https://github.com/emberjs/rfcs/blob/master/text/0213-custom-components.md):

> This RFC introduces the concept of *component managers*. A component manager
> is an object that is responsible for coordinating the lifecycle events that
> occurs when invoking, rendering and re-rendering a component.

Add a brief `## Terminology` section right after `Summary` only when existing
terms in the codebase are genuinely overloaded and would cause misreading, as
in **Ember RFC 0410 (Tracked Properties)**:

> Because of the occasional overlap in terminology when discussing similar
> features, this document uses the following language consistently:
>
> - A **getter** is an ES5 JavaScript feature that executes a function to
>   determine the value of a property. The function is executed every time the
>   property is accessed.
> - A **computed property** is a property on an Ember object whose value is
>   lazily produced by executing a function. That value is nearly always cached
>   until one of computed property's dependencies changes.
> - A **tracked property** refers to any class field that has been instrumented
>   with `@tracked`. Unlike computed properties, tracked properties are *never*
>   getters or setters.

### 3. Motivation & Guide-Level: warm, concrete walkthrough of real problem cases

Walk beside a smart peer: explain the simple mental model first, then trace a
concrete case where today's mechanism breaks down, and carry those same
examples forward as you show how the new design resolves them.

From [**Rust RFC 2094 (Non-Lexical Lifetimes)**](https://github.com/rust-lang/rfcs/blob/master/text/2094-nll.md) by Niko Matsakis:

> ### What is a lifetime?
>
> The basic idea of the borrow checker is that values may not be mutated or
> moved while they are borrowed, but how do we know whether a value is
> borrowed? The idea is quite simple: whenever you create a borrow, the
> compiler assigns the resulting reference a **lifetime**. This lifetime
> corresponds to the span of the code where the reference may be used.
>
> [...]
>
> So long as a reference is only used within one statement, today's lifetimes
> are typically adequate. Problems arise however when you have a reference that
> spans multiple statements. In that case, the compiler requires the lifetime
> to be the innermost expression (which is often a block) that encloses both
> statements, and that is typically much bigger than is really necessary or
> desired. Let's look at some example problem cases. Later on, we'll see how
> non-lexical lifetimes fix these cases.
>
> ### Problem case #1: references assigned into a variable
>
> One common problem case is when a reference is assigned into a variable.
> Consider this trivial variation of the previous example, where the
> `&mut data[..]` slice is not passed directly to `capitalize`, but is instead
> stored into a local variable:
>
> ```rust
> fn bar() {
>     let mut data = vec!['a', 'b', 'c'];
>     let slice = &mut data[..]; // <-+ 'lifetime
>     capitalize(slice);         //   |
>     data.push('d'); // ERROR!  //   |
>     data.push('e'); // ERROR!  //   |
>     data.push('f'); // ERROR!  //   |
> } // <------------------------------+
> ```

Notice the rhythm: conversational, curious, completely free of defensive
throat-clearing, and immediately concrete.

### 4. Reference-Level: crisp, economical specification prose (plus layering or Appendices)

In `Reference-Level Explanation`, shift cleanly from warm walkthrough into
economical specification prose organized by semantic concept. Short paragraphs
carry the invariants directly alongside exact types or equivalences, avoiding
nested checklist bullets. When exhaustive matrices, edge-case proofs, or
non-goals would bog down a first read, layer the explanation (as in Rust RFC
2094) or move them into labeled Appendices (as in
[Rust RFC 3498, *Lifetime Capture Rules 2024*](https://github.com/rust-lang/rfcs/blob/master/text/3498-lifetime-capture-rules-2024.md)).

From [**Rust RFC 2394 (`async_await`)**](https://github.com/rust-lang/rfcs/blob/master/text/2394-async_await.md) by withoutboats:

> ### Return type of `async` functions, closures, and blocks
>
> The return type of an async function is a unique anonymous type generated by
> the compiler, similar to the type of a closure. You can think of this type as
> being like an enum, with one variant for every "yield point" of the function -
> the beginning of it, the await expressions, and every return. Each variant
> stores the state that is needed to be stored to resume control from that yield
> point.
>
> When the function is called, this anonymous type is returned in its initial
> state, which contains all of the arguments to this function.
>
> #### Trait bounds
>
> The anonymous return type implements `Future`, with the return type as its
> `Item`. Polling it advances the state of the function, returning `Pending`
> when it hits an `await` point, and `Ready` with the item when it hits a
> `return` point. Any attempt to poll it after it has already returned `Ready`
> once will panic.
>
> The anonymous return type has a negative impl for the `Unpin` trait - that is
> `impl !Unpin`. This is because the future could have internal references which
> means it needs to never be moved.
>
> ### Lifetime capture in the anonymous future
>
> All of the input lifetimes to this function are captured in the future
> returned by the async function, because it stores all of the arguments to the
> function in its initial state (and possibly later states). That is, given a
> function like this:
>
> ```rust
> async fn foo(arg: &str) -> usize { ... }
> ```
>
> It has an equivalent type signature to this:
>
> ```rust
> fn foo<'a>(arg: &'a str) -> impl Future<Output = usize> + 'a { ... }
> ```
>
> This is different from the default for `impl Trait`, which does not capture
> the lifetime. This is a big part of why the return type is `T` instead of
> `impl Future<Output = T>`.

### 5. Rationale and Alternatives: steelman the real rival honestly

Give the smartest competing design its honest framing and upside before showing
the concrete constraint that tips the decision.

From **Rust RFC 2394 (`async_await`)**:

> ### The return type (`T` instead of `impl Future<Output = T>`)
>
> The return type of an asynchronous function is a sort of complicated
> question. There are two different perspectives on the return type of an async
> fn: the "interior" return type - the type that you return with the `return`
> keyword, and the "exterior" return type - the type that the function returns
> when you call it.
>
> Most statically typed languages with async fns display the "outer" return
> type in the function signature. This RFC proposes instead to display the
> "inner" return type in the function signature. This has both advantages and
> disadvantages.
>
> #### The lifetime elision problem
>
> As alluded to previously, the returned future captures all input lifetimes.
> By default, `impl Trait` does not capture any lifetimes. To accurately
> reflect the outer return type, it would become necessary to eliminate
> lifetime elision:
>
> ```rust
> async fn foo<'ret, 'a: 'ret, 'b: 'ret>(x: &'a i32, y: &'b i32) -> impl Future<Output = i32> + 'ret {
>      *x + *y
> }
> ```
>
> This would be very unergonomic and make async both much less pleasant to use
> and much less easy to learn. This issue weighs heavily in the decision to
> prefer returning the interior type.
>
> We could have it return `impl Future` but have lifetime capture work
> differently for the return type of `async fn` than other functions; this seems
> worse than showing the interior type.

### 6. Prior Art and Unresolved Questions: subheadings and paragraphs, not bold checklists

Notice how classic RFCs avoid reverting to `- **Topic:** ...` bullets in the
closing sections. `Prior Art` tells the comparative story in one or two tight
paragraphs; each substantive open question in `Unresolved Questions` gets its
own `###` subheading and prose framing (using plain numbered options only when
enumerating concrete candidate designs).

From **Ember RFC 0410 (Tracked Properties)**:

> ## Prior Art
>
> Tracked properties were first implemented in Glimmer.js, and were recently
> polyfilled with clever usage of `notifyPropertyChange` by the
> `sparkles-components` addon. These initial implementations inform the design
> in this RFC, but differ from it in some key ways. For instance, both
> Sparkles's and early versions of Glimmer's `@tracked` did not have an
> autotracking stack, and instead relied on explicit dependency keys. After
> benchmarking showed that autotracking was a viable strategy, the API for
> `@tracked` was updated to what is proposed here.

From **Rust RFC 2394 (`async_await`)**:

> ## Unresolved questions
>
> ### Final syntax for the `await` expression
>
> Though this RFC proposes that `await` be a built-in macro, we'd prefer that
> some day it be a normal control flow construct. The unresolved question about
> this is how to handle its precedence & whether or not to require delimiters of
> some kind.
>
> In particular, `await` has an interesting interaction with `?`. It is very
> common to have a future which will evaluate to a `Result`, which the user will
> then want to apply `?` to. This implies that await should have a tighter
> precedence than `?`, so that the pattern will work how users wish it to.
> However, because it introduces a space, it doesn't look like this is the
> precedence you would get:
>
> ```
> await future?
> ```
>
> There are a couple of possible solutions:
>
> 1. Require delimiters of some kind, maybe braces or parens or either, so that
>    it will look more like how you expect - `await { future }?` - this is rather
>    noisy.
> 2. Define the precedence as the obvious, if inconvenient precedence, requiring
>    users to write `(await future)?` - this seems very surprising for users.
> 3. Define the precedence as the inconvenient precedence - this seems equally
>    surprising as the other precedence.
> 4. Introduce a special syntax to handle the multiple applications, such as
>    `await? future` - this seems very unusual in its own way.
>
> This is left as an unresolved question to find another solution or decide which
> of these is least bad.
