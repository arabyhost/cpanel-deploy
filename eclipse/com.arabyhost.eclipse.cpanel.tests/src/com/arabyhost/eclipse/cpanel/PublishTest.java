package com.arabyhost.eclipse.cpanel;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.eclipse.core.resources.IFile;
import org.eclipse.core.resources.IFolder;
import org.eclipse.core.resources.IProject;
import org.eclipse.core.resources.IResource;
import org.eclipse.core.resources.ResourcesPlugin;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.jobs.IJobChangeEvent;
import org.eclipse.core.runtime.jobs.Job;
import org.eclipse.core.runtime.jobs.JobChangeAdapter;
import org.eclipse.jface.viewers.StructuredSelection;
import org.eclipse.swt.SWT;
import org.eclipse.swt.widgets.Button;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Control;
import org.eclipse.swt.widgets.Display;
import org.eclipse.swt.widgets.Event;
import org.eclipse.swt.widgets.Label;
import org.eclipse.swt.widgets.Shell;
import org.eclipse.swt.widgets.Text;
import org.eclipse.ui.IViewPart;
import org.eclipse.ui.IWorkbenchPage;
import org.eclipse.ui.PlatformUI;
import org.eclipse.ui.console.ConsolePlugin;
import org.eclipse.ui.console.IConsole;
import org.eclipse.ui.console.MessageConsole;
import org.eclipse.ui.handlers.IHandlerService;
import org.eclipse.ui.intro.IIntroManager;
import org.eclipse.ui.navigator.resources.ProjectExplorer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Publishes the way a person does: chooses a folder, runs the menu's command, fills the dialog and presses Publish. */
class PublishTest {

    private static final int HOST = 0;
    private static final int USERNAME = 1;
    private static final int TOKEN = 2;
    private static final int TARGET = 3;
    private static final int LEAVE_OUT = 4;

    private Path home;
    private StandIn cpanel;
    private IProject project;
    private IStatus result;

    @BeforeEach
    void place() throws Exception {
        IIntroManager welcome = PlatformUI.getWorkbench().getIntroManager();
        if (welcome.getIntro() != null) {
            welcome.closeIntro(welcome.getIntro());
        }
        home = Files.createTempDirectory("home");
        Files.createDirectories(home.resolve("public_html/shop"));
        Files.writeString(home.resolve("public_html/shop/stays.txt"), "there before");
        Files.writeString(home.resolve("public_html/shop/index.html"), "old");
        cpanel = new StandIn(home);
        project = ResourcesPlugin.getWorkspace().getRoot().getProject("shop");
        project.create(null);
        project.open(null);
        write("site/index.html", "<h1>متجر</h1>");
        write("site/css/site.css", "h1 { color: teal }");
        write("site/صور/شعار.svg", "<svg/>");
        write("site/.env", "PASSWORD=1");
        write("site/node_modules/x/index.js", "0");
        write("site/notes/draft.txt", "not yet");
        write("src/Shop.java", "class Shop {}");
        write(".classpath", "<classpath/>");
    }

    @AfterEach
    void leave() throws Exception {
        cpanel.stop();
        project.delete(true, true, null);
    }

    @Test
    void publishesAFolder() throws Exception {
        publish(project.getFolder("site"), null, dialog -> {
            type(dialog, HOST, cpanel.name());
            type(dialog, USERNAME, "demo");
            type(dialog, TOKEN, StandIn.TOKEN);
            type(dialog, TARGET, "public_html/shop");
            type(dialog, LEAVE_OUT, "node_modules, notes/draft.txt");
            assertTrue(texts(dialog).contains("3 files, "), texts(dialog));
        });
        assertTrue(result.isOK(), result.toString());
        assertEquals("css/site.css, index.html, stays.txt, صور/شعار.svg", onServer("public_html/shop"));
        assertEquals("<h1>متجر</h1>", Files.readString(home.resolve("public_html/shop/index.html")));
        assertEquals(0, cpanel.parked());
        String log = log();
        assertTrue(log.contains("Left out, it usually holds passwords: .env"), log);
        assertTrue(log.contains("Packed 3 files, "), log);
        assertTrue(log.contains("Published to public_html/shop on " + cpanel.name()), log);
        // The settings are in the project, the token is not.
        project.refreshLocal(IResource.DEPTH_INFINITE, null);
        String settings = read(project.getFile(".settings/com.arabyhost.eclipse.cpanel.prefs"));
        assertTrue(settings.contains("username=demo") && settings.contains("target.site=public_html/shop"), settings);
        assertFalse(settings.contains(StandIn.TOKEN), settings);

        // The second time everything is filled in: one press publishes the change.
        write("site/index.html", "new");
        List<String> shown = new ArrayList<>();
        publish(project.getFolder("site"), null, dialog -> fields(dialog).forEach(one -> shown.add(one.getText())));
        assertEquals(List.of(cpanel.name(), "demo", StandIn.TOKEN, "public_html/shop", "node_modules, notes/draft.txt"), shown);
        assertTrue(result.isOK(), result.toString());
        assertEquals("new", Files.readString(home.resolve("public_html/shop/index.html")));
    }

    @Test
    void aTokenThatIsNotKept() throws Exception {
        publish(project.getFolder("site"), null, dialog -> {
            type(dialog, HOST, cpanel.name());
            type(dialog, USERNAME, "demo");
            type(dialog, TOKEN, StandIn.TOKEN);
            button(dialog, "Keep the token in Eclipse's secure storage").setSelection(false);
        });
        assertTrue(result.isOK(), result.toString());
        assertTrue(Files.exists(home.resolve("public_html/index.html")));
        List<String> shown = new ArrayList<>();
        cancel(project.getFolder("site"), null, dialog -> {
            fields(dialog).forEach(one -> shown.add(one.getText()));
            assertFalse(button(dialog, "Publish").isEnabled());
        });
        assertEquals("", shown.get(TOKEN));
    }

    @Test
    void aWrongToken() throws Exception {
        publish(project.getFolder("site"), null, dialog -> {
            type(dialog, HOST, cpanel.name());
            type(dialog, USERNAME, "demo");
            type(dialog, TOKEN, "WRONGTOKEN123");
        });
        assertEquals(IStatus.ERROR, result.getSeverity());
        assertTrue(result.getMessage().contains("cPanel refused the username or the API token"), result.getMessage());
        assertFalse(result.getMessage().contains("WRONGTOKEN123"));
        assertEquals("shop/index.html, shop/stays.txt", onServer("public_html"));
    }

    @Test
    void whatTheDialogSaysBeforeAnythingIsSent() throws Exception {
        cancel(project, "project", dialog -> {
            assertTrue(texts(dialog).contains("This is the whole project"), texts(dialog));
            assertFalse(button(dialog, "Publish").isEnabled());
            type(dialog, HOST, "ftp://example.com/x");
            type(dialog, USERNAME, "demo");
            type(dialog, TOKEN, StandIn.TOKEN);
            assertTrue(texts(dialog).contains("is not a server name"), texts(dialog));
            type(dialog, HOST, "server.example.com");
            assertTrue(button(dialog, "Publish").isEnabled());
            type(dialog, TARGET, "../other");
            assertFalse(button(dialog, "Publish").isEnabled());
            type(dialog, TARGET, "public_html");
        });
    }

    /** Makes the picture of the readme. */
    @Test
    void picture() throws Exception {
        Shell window = PlatformUI.getWorkbench().getActiveWorkbenchWindow().getShell();
        window.setBounds(0, 0, 1280, 800);
        ConsolePlugin.getDefault().getConsoleManager().removeConsoles(ConsolePlugin.getDefault().getConsoleManager().getConsoles());
        for (String page : new String[] {"about", "contact", "products", "orders"}) {
            write("site/" + page + ".html", ("<p>" + page + "</p>\n").repeat(900));
        }
        cancel(project.getFolder("site"), "dialog", dialog -> {
            type(dialog, HOST, "server.example.com");
            type(dialog, USERNAME, "demo");
            type(dialog, TOKEN, StandIn.TOKEN);
            type(dialog, LEAVE_OUT, "node_modules, *.map");
            dialog.setLocation(340, 130);
        });
    }

    @Test
    void anEmptyFolder() throws Exception {
        project.getFolder("nothing").create(true, true, null);
        publish(project.getFolder("nothing"), null, dialog -> {
            type(dialog, HOST, cpanel.name());
            type(dialog, USERNAME, "demo");
            type(dialog, TOKEN, StandIn.TOKEN);
        });
        assertEquals("There are no files to publish in /shop/nothing.", result.getMessage());
    }

    private void publish(IResource chosen, String shot, Consumer<Shell> hands) throws Exception {
        result = null;
        JobChangeAdapter ears = new JobChangeAdapter() {
            @Override
            public void done(IJobChangeEvent event) {
                if (event.getJob() instanceof PublishJob) {
                    result = event.getResult();
                }
            }
        };
        Job.getJobManager().addJobChangeListener(ears);
        try {
            open(chosen, shot, hands, "Publish");
            long end = System.currentTimeMillis() + 30000;
            while (result == null && System.currentTimeMillis() < end) {
                wait(100);
            }
            assertTrue(result != null, "The job did not end");
            wait(500);
            for (Shell shell : Display.getCurrent().getShells()) {
                if (shell.getText().equals("Problem Occurred")) {
                    shell.close();
                }
            }
        } finally {
            Job.getJobManager().removeJobChangeListener(ears);
        }
    }

    private static void cancel(IResource chosen, String shot, Consumer<Shell> hands) throws Exception {
        open(chosen, shot, hands, "Cancel");
    }

    private static void open(IResource chosen, String shot, Consumer<Shell> hands, String last) throws Exception {
        IWorkbenchPage page = PlatformUI.getWorkbench().getActiveWorkbenchWindow().getActivePage();
        IViewPart explorer = page.showView(ProjectExplorer.VIEW_ID);
        ((ProjectExplorer) explorer).getCommonViewer().setSelection(new StructuredSelection(chosen), true);
        wait(300);
        Throwable[] trouble = {null};
        Display.getCurrent().timerExec(1200, () -> {
            Shell dialog = null;
            try {
                dialog = Arrays.stream(Display.getCurrent().getShells()).filter(one -> one.isVisible() && one.getText().equals("Publish to cPanel")).findFirst().orElseThrow();
                hands.accept(dialog);
                if (shot != null) {
                    wait(500);
                    shoot(shot);
                }
                button(dialog, last).notifyListeners(SWT.Selection, new Event());
            } catch (RuntimeException | Error e) {
                trouble[0] = e;
                if (dialog != null) {
                    dialog.close();
                }
            }
        });
        page.getWorkbenchWindow().getService(IHandlerService.class).executeCommand("com.arabyhost.eclipse.cpanel.publish", null);
        if (trouble[0] != null) {
            throw new AssertionError(trouble[0]);
        }
    }

    private String onServer(String folder) throws IOException {
        Path root = home.resolve(folder);
        try (Stream<Path> files = Files.walk(root)) {
            return String.join(", ", files.filter(Files::isRegularFile).map(file -> root.relativize(file).toString()).sorted().toList());
        }
    }

    private static String log() {
        wait(300);
        for (IConsole console : ConsolePlugin.getDefault().getConsoleManager().getConsoles()) {
            if (console.getName().equals(Log.NAME)) {
                return ((MessageConsole) console).getDocument().get();
            }
        }
        return "";
    }

    private void write(String path, String text) throws Exception {
        IFile file = project.getFile(path);
        List<IFolder> missing = new ArrayList<>();
        for (IResource at = file.getParent(); at instanceof IFolder && !at.exists(); at = at.getParent()) {
            missing.add(0, (IFolder) at);
        }
        for (IFolder folder : missing) {
            folder.create(true, true, null);
        }
        ByteArrayInputStream in = new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8));
        if (file.exists()) {
            file.setContents(in, true, false, null);
        } else {
            file.create(in, true, null);
        }
    }

    private static String read(IFile file) throws Exception {
        return new String(file.getContents().readAllBytes(), StandardCharsets.UTF_8);
    }

    private static List<Text> fields(Shell dialog) {
        return all(dialog, Text.class).stream().filter(one -> (one.getStyle() & SWT.READ_ONLY) == 0).toList();
    }

    private static void type(Shell dialog, int which, String text) {
        fields(dialog).get(which).setText(text);
    }

    private static Button button(Shell dialog, String label) {
        return all(dialog, Button.class).stream().filter(one -> one.getText().replace("&", "").equals(label)).findFirst().orElseThrow();
    }

    /** Everything the dialog says, on one line. */
    private static String texts(Shell dialog) {
        StringBuilder said = new StringBuilder();
        for (Control one : all(dialog, Control.class)) {
            if (one instanceof Label) {
                said.append(((Label) one).getText()).append(' ');
            } else if (one instanceof Text && (one.getStyle() & SWT.READ_ONLY) != 0) {
                said.append(((Text) one).getText()).append(' ');
            }
        }
        return said.toString().replace('\n', ' ');
    }

    private static <T extends Control> List<T> all(Composite parent, Class<T> kind) {
        List<T> found = new ArrayList<>();
        for (Control child : parent.getChildren()) {
            if (kind.isInstance(child)) {
                found.add(kind.cast(child));
            }
            if (child instanceof Composite) {
                found.addAll(all((Composite) child, kind));
            }
        }
        return found;
    }

    private static void wait(int milliseconds) {
        Display display = Display.getCurrent();
        long end = System.currentTimeMillis() + milliseconds;
        while (System.currentTimeMillis() < end) {
            if (!display.readAndDispatch()) {
                try {
                    Thread.sleep(20);
                } catch (InterruptedException e) {
                    return;
                }
            }
        }
    }

    /** The whole screen, for the pictures on our page. Only where the program "import" is installed. */
    private static void shoot(String name) {
        File folder = new File(System.getProperty("shots", "target/shots"));
        folder.mkdirs();
        try {
            new ProcessBuilder("import", "-window", "root", new File(folder, name + ".png").getPath()).inheritIO().start().waitFor();
        } catch (Exception e) {
            System.out.println("No picture: " + e.getMessage());
        }
    }
}
