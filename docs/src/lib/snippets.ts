/** The code of the home page. `<i>` marks a keyword or a command, `<u>` a string. */
export const SERVER = [
  {
    id: 'node',
    label: 'Node',
    html: `<i>import</i> { validateFormData } <i>from</i> <u>'@streamline-pulse/formkrafter-core'</u>

<i>const</i> { valid, errors } = validateFormData(spec, req.body, <u>'en'</u>)
<i>if</i> (!valid) <i>return</i> res.status(422).json(errors)`,
  },
  {
    id: 'python',
    label: 'Python',
    html: `<i>from</i> formkrafter <i>import</i> validate_form_data

result = validate_form_data(spec, payload, locale=<u>"en"</u>)
<i>if not</i> result.valid:
    <i>return</i> 422, result.errors`,
  },
  {
    id: 'rust',
    label: 'Rust',
    html: `<i>let</i> result = formkrafter::validate_form_data(
    &amp;spec,
    &amp;formkrafter::js::Js::from_json(&amp;payload),
    Some(<u>"en"</u>),
    None,
)?;
<i>if</i> !result.valid {
    <i>return</i> result.errors;
}`,
  },
]

export const INSTALL = [
  {
    id: 'react',
    en: 'React',
    fr: 'React',
    html: `<i>npm install</i> @streamline-pulse/formkrafter-react

<i>import</i> { FkFormBuilder, FkFormRender } <i>from</i> <u>'@streamline-pulse/formkrafter-react'</u>
<i>import</i> <u>'@streamline-pulse/formkrafter-wc/styles.css'</u>

&lt;FkFormBuilder onSpecChange={(e) =&gt; save(e.detail.spec)} /&gt;
&lt;FkFormRender spec={spec} locale=<u>"en"</u> onFormSubmit={(e) =&gt; send(e.detail.data)} /&gt;`,
  },
  {
    id: 'vue',
    en: 'Vue',
    fr: 'Vue',
    html: `<i>npm install</i> @streamline-pulse/formkrafter-vue

<i>import</i> { FkFormBuilder, FkFormRender } <i>from</i> <u>'@streamline-pulse/formkrafter-vue'</u>
<i>import</i> <u>'@streamline-pulse/formkrafter-wc/styles.css'</u>

&lt;FkFormBuilder @spec-change="save($event.detail.spec)" /&gt;
&lt;FkFormRender :spec="spec" locale="en" @form-submit="send($event.detail.data)" /&gt;`,
  },
  {
    id: 'native',
    en: 'React Native',
    fr: 'React Native',
    html: `<i>npm install</i> @streamline-pulse/formkrafter-react-native

<i>import</i> { FormRenderer } <i>from</i> <u>'@streamline-pulse/formkrafter-react-native'</u>

&lt;FormRenderer spec={spec} locale=<u>"en"</u> onSubmit={send} /&gt;`,
  },
  {
    id: 'wc',
    en: 'Plain page',
    fr: 'Page simple',
    html: `<i>npm install</i> @streamline-pulse/formkrafter-wc

<i>import</i> <u>'@streamline-pulse/formkrafter-wc'</u>
<i>import</i> <u>'@streamline-pulse/formkrafter-wc/styles.css'</u>

<i>const</i> form = document.querySelector(<u>'fk-form-render'</u>)
form.spec = spec
form.locale = <u>'en'</u>`,
  },
]
