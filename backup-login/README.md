# The usual picture beside the sign-in form

A copy of the sign-in page as it was before New Year 2027: a thought is written
down, broken into small steps and finished together. The New Year tree
(`static/authscene-newyear.js` and `.css`) stands in for it for a while.

| File | What it is |
| --- | --- |
| `authscene.js` | the moving picture, same as `static/authscene.js`, which is still there |
| `auth.html` | the whole page as it was |
| `scene.css` | the picture's styles, still in `static/site.css` too |

Nothing here is served. To bring it back, in `static/auth.html`:

1. change `/static/authscene-newyear.js` to `/static/authscene.js`
2. take out the line of `/static/authscene-newyear.css`

Its texts are still in `static/phrases.js` and `static/i18n/`, in every language.
