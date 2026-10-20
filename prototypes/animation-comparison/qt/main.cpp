// PROTOTYPE: isolated animation comparison, no production integration.
#include <QGuiApplication>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QFile>
#include <QJsonDocument>
#include <QJsonObject>
#include <QJsonArray>
#include <QDateTime>
#include <QQuickWindow>
#include <QTimer>
#include <QElapsedTimer>
#include <QDir>
#include <QStyleHints>
class Evidence : public QObject {
 Q_OBJECT
 QFile out;
public:
 Evidence(){out.setFileName(qEnvironmentVariable("DEKKI_LOG_PATH", "/tmp/dekki-qt.jsonl"));if(!out.open(QIODevice::WriteOnly|QIODevice::Truncate))qFatal("Cannot open evidence log");}
 Q_INVOKABLE void event(QString kind,QVariantMap data={}){ auto o=QJsonObject::fromVariantMap(data);o["event"]=kind;o["timestamp_ms"]=QDateTime::currentMSecsSinceEpoch();out.write(QJsonDocument(o).toJson(QJsonDocument::Compact)+"\n");out.flush(); }
};
int main(int argc,char**argv){QGuiApplication app(argc,argv);Evidence ev;QQmlApplicationEngine engine;
 QString assets=qEnvironmentVariable("DEKKI_ASSET_DIR");QFile file(assets+"/manifest.json");if(!file.open(QIODevice::ReadOnly))qFatal("Set DEKKI_ASSET_DIR to generated corpus");
 auto doc=QJsonDocument::fromJson(file.readAll());engine.rootContext()->setContextProperty("corpus",doc.object()["items"].toArray().toVariantList());engine.rootContext()->setContextProperty("assetRoot",QUrl::fromLocalFile(assets+"/").toString());engine.rootContext()->setContextProperty("itemCount",qEnvironmentVariableIntValue("DEKKI_COUNT")?:5000);engine.rootContext()->setContextProperty("evidence",&ev);engine.rootContext()->setContextProperty("osReducedMotion",qEnvironmentVariableIntValue("DEKKI_REDUCED_MOTION")==1);engine.rootContext()->setContextProperty("autoRun",qEnvironmentVariableIntValue("DEKKI_AUTORUN")==1);
 engine.load(QUrl("qrc:/Main.qml"));if(engine.rootObjects().isEmpty())return 1;auto window=qobject_cast<QQuickWindow*>(engine.rootObjects().first());QElapsedTimer clock;clock.start();auto previous=std::make_shared<qint64>(0);QObject::connect(window,&QQuickWindow::frameSwapped,&app,[&,previous](){auto now=clock.nsecsElapsed();if(*previous)ev.event("frame_callback",{{"callback_interval_ms",(now-*previous)/1e6}});*previous=now;});
 ev.event("environment",{{"qt",qVersion()},{"platform",QGuiApplication::platformName()},{"count",qEnvironmentVariableIntValue("DEKKI_COUNT")?:5000},{"measurement","frameSwapped callback; not compositor presentation"}});double seconds=qEnvironmentVariable("DEKKI_EXIT_AFTER").toDouble();if(seconds>0)QTimer::singleShot(qRound(seconds*1000),&app,&QCoreApplication::quit);return app.exec();}
#include "main.moc"
